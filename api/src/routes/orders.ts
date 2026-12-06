import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "../db";
import type { OrderSyncEvent } from "../durable-objects/OrderSyncDO";
import { getCachedJson } from "../lib/cache";
import { buildEscPosReceipt } from "../lib/escpos";
import { created, fail, ok } from "../lib/response";
import { requireAuth } from "../middleware/auth";
import { requireIdempotency } from "../middleware/idempotency";
import type { AppEnv } from "../types";

export const orderRoutes = new Hono<AppEnv>();

orderRoutes.use("*", requireAuth);

function broadcastOrder(
  env: Env,
  ctx: { waitUntil(promise: Promise<unknown>): void },
  event: OrderSyncEvent
) {
  const stub = env.ORDER_SYNC_DO.getByName("default-store");
  ctx.waitUntil(stub.broadcastOrderEvent(event));
}

const createOrderSchema = z.object({
  type: z.enum(["dine_in", "take_away", "delivery"]).default("dine_in"),
  customerId: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string(),
        quantity: z.number().int().positive(),
        optionIds: z.array(z.string()).optional(),
      })
    )
    .min(1),
});

orderRoutes.post("/", requireIdempotency, async (c) => {
  const user = c.get("user");
  const body = await c.req.json().catch(() => null);
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) return fail(c, "Validation error", 400, parsed.error.flatten());

  const db = createDb(c.env.DB);
  const orderId = crypto.randomUUID();
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}`;

  let grossTotal = 0;
  const itemRows: Array<typeof schema.orderItems.$inferInsert> = [];
  const optionRows: Array<typeof schema.orderItemOptions.$inferInsert> = [];

  for (const item of parsed.data.items) {
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, item.productId))
      .limit(1);

    if (!product || product.deletedAt) {
      return fail(c, `Product ${item.productId} not found`, 404);
    }
    if (product.stock < item.quantity) {
      return fail(c, `Insufficient stock for ${product.name}`, 400);
    }

    let optionsPrice = 0;
    const orderItemId = crypto.randomUUID();

    if (item.optionIds?.length) {
      for (const optId of item.optionIds) {
        const [opt] = await db
          .select()
          .from(schema.productOptions)
          .where(eq(schema.productOptions.id, optId))
          .limit(1);
        if (opt) {
          optionsPrice += opt.additionalPrice;
          optionRows.push({
            id: crypto.randomUUID(),
            orderItemId,
            productOptionId: opt.id,
            optionName: opt.name,
            priceAtSale: opt.additionalPrice,
          });
        }
      }
    }

    const unitPrice = product.price + optionsPrice;
    const subtotal = unitPrice * item.quantity;
    grossTotal += subtotal;

    itemRows.push({
      id: orderItemId,
      orderId,
      productId: product.id,
      productName: product.name,
      quantity: item.quantity,
      priceAtSale: unitPrice,
      costPriceAtSale: product.costPrice,
      subtotal,
      discountAmount: 0,
      netSubtotal: subtotal,
    });

    // Deduct stock & record history
    const newStock = product.stock - item.quantity;
    await db
      .update(schema.products)
      .set({ stock: newStock, updatedAt: new Date().toISOString() })
      .where(eq(schema.products.id, product.id));

    await db.insert(schema.stockHistory).values({
      id: crypto.randomUUID(),
      productId: product.id,
      userId: user.id,
      changeAmount: -item.quantity,
      previousStock: product.stock,
      newStock,
      reason: `Order ${orderNumber}`,
    });
  }

  const [openShift] = await db
    .select()
    .from(schema.shifts)
    .where(eq(schema.shifts.status, "open"))
    .limit(1);

  const [order] = await db
    .insert(schema.orders)
    .values({
      id: orderId,
      orderNumber,
      userId: user.id,
      customerId: parsed.data.customerId,
      shiftId: openShift?.id,
      type: parsed.data.type,
      status: "open",
      grossTotal,
      discountAmount: 0,
      netTotal: grossTotal,
    })
    .returning();

  await db.insert(schema.orderItems).values(itemRows);
  if (optionRows.length > 0) {
    await db.insert(schema.orderItemOptions).values(optionRows);
  }

  broadcastOrder(c.env, c.executionCtx, {
    type: "order:created",
    orderId,
    orderNumber,
    status: "open",
    payload: order,
    timestamp: new Date().toISOString(),
  });

  return created(c, { ...order, items: itemRows }, "Order created");
});

orderRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(100);
  return ok(c, rows);
});

orderRoutes.get("/:id", async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
  if (!order) return fail(c, "Order not found", 404);

  const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, id));
  return ok(c, { ...order, items });
});

orderRoutes.post("/:id/pay/manual", requireIdempotency, async (c) => {
  const id = c.req.param("id");
  const body: { paymentMethodId?: number; cashReceived?: number } = await c.req
    .json()
    .catch(() => ({}));

  const db = createDb(c.env.DB);
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
  if (!order) return fail(c, "Order not found", 404);
  if (order.status === "paid") return fail(c, "Order already paid", 400);

  const cashReceived = body.cashReceived ?? order.netTotal;
  if (cashReceived < order.netTotal) {
    return fail(c, "Cash received is less than net total", 400);
  }

  const changeDue = cashReceived - order.netTotal;
  const [updated] = await db
    .update(schema.orders)
    .set({
      status: "paid",
      paymentMethodId: body.paymentMethodId ?? 1,
      cashReceived,
      changeDue,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.orders.id, id))
    .returning();

  broadcastOrder(c.env, c.executionCtx, {
    type: "order:paid",
    orderId: id,
    orderNumber: order.orderNumber,
    status: "paid",
    payload: updated,
    timestamp: new Date().toISOString(),
  });

  return ok(c, updated, "Payment confirmed");
});

/**
 * Optional Midtrans Snap payment initiation.
 * Active only when MIDTRANS_SERVER_KEY secret is configured.
 * Cash and static QRIS payments work without any API key via /pay/manual.
 */
orderRoutes.post("/:id/pay/midtrans", async (c) => {
  const serverKey = c.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) {
    return fail(
      c,
      "Midtrans is not configured (MIDTRANS_SERVER_KEY not set). Use /pay/manual for cash or static QRIS.",
      501
    );
  }

  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
  if (!order) return fail(c, "Order not found", 404);
  if (order.status === "paid") return fail(c, "Order already paid", 400);

  const isProd = c.env.MIDTRANS_IS_PRODUCTION === "true";
  const snapUrl = isProd
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";

  const authHeader = `Basic ${btoa(`${serverKey}:`)}`;
  const res = await fetch(snapUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: order.orderNumber,
        gross_amount: order.netTotal,
      },
    }),
  });

  if (!res.ok) {
    return fail(c, "Failed to create Midtrans transaction", 502);
  }

  const snapData = (await res.json()) as { token: string; redirect_url: string };
  return ok(c, snapData, "Midtrans Snap token created");
});

orderRoutes.post("/:id/update-status", async (c) => {
  const id = c.req.param("id");
  const body: { status?: "open" | "in_progress" | "ready" | "paid" | "cancelled" | "refunded" } = await c.req
    .json()
    .catch(() => ({}));
  if (!body.status) return fail(c, "status is required", 400);

  const db = createDb(c.env.DB);
  const [updated] = await db
    .update(schema.orders)
    .set({ status: body.status, updatedAt: new Date().toISOString() })
    .where(eq(schema.orders.id, id))
    .returning();
  if (!updated) return fail(c, "Order not found", 404);

  broadcastOrder(c.env, c.executionCtx, {
    type: "order:status_changed",
    orderId: id,
    orderNumber: updated.orderNumber,
    status: body.status,
    timestamp: new Date().toISOString(),
  });

  return ok(c, updated, "Order status updated");
});

orderRoutes.post("/:id/cancel", async (c) => {
  const id = c.req.param("id");
  const body: { cancellationReasonId?: number; cancellationNotes?: string } = await c.req
    .json()
    .catch(() => ({}));

  const db = createDb(c.env.DB);
  const [updated] = await db
    .update(schema.orders)
    .set({
      status: "cancelled",
      cancellationReasonId: body.cancellationReasonId,
      cancellationNotes: body.cancellationNotes,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.orders.id, id))
    .returning();
  if (!updated) return fail(c, "Order not found", 404);

  broadcastOrder(c.env, c.executionCtx, {
    type: "order:cancelled",
    orderId: id,
    orderNumber: updated.orderNumber,
    status: "cancelled",
    timestamp: new Date().toISOString(),
  });

  return ok(c, updated, "Order cancelled");
});

/**
 * Web Bluetooth Print Data endpoint:
 * Returns ESC/POS binary commands (base64) + structured receipt data.
 */
orderRoutes.get("/:id/print-data", async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1);
  if (!order) return fail(c, "Order not found", 404);

  const items = await db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, id));
  const branding = await getCachedJson<{
    storeName?: string;
    storeAddress?: string;
    storePhone?: string;
    receiptFooter?: string;
  }>(c.env.KV, "settings:branding");

  const user = c.get("user");
  const printable = {
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    type: order.type,
    cashierName: user.name,
    storeName: branding?.storeName ?? c.env.APP_NAME ?? "POS Kasir",
    storeAddress: branding?.storeAddress,
    storePhone: branding?.storePhone,
    receiptFooter: branding?.receiptFooter,
    items: items.map((i) => ({
      name: i.productName,
      quantity: i.quantity,
      priceAtSale: i.priceAtSale,
      netSubtotal: i.netSubtotal,
    })),
    grossTotal: order.grossTotal,
    discountAmount: order.discountAmount,
    netTotal: order.netTotal,
    cashReceived: order.cashReceived,
    changeDue: order.changeDue,
    paymentMethod: order.paymentMethodId ? `Method #${order.paymentMethodId}` : "Tunai",
  };

  const escpos = buildEscPosReceipt(printable);
  return ok(c, { ...printable, ...escpos }, "Print data ready");
});
