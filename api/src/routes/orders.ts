import {
	DEFAULT_TAX_SETTINGS,
	type MidtransSnap,
	midtransNotification,
	type Order,
	type OrderItem,
	type OrderStatus,
	type OrderWithItems,
	orderApplyPromotion,
	orderCancel,
	orderCreate,
	orderUpdateStatus,
	payManual,
	type TaxSettings,
	taxSettings,
} from "@lokakas/shared";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { getCachedJson } from "../lib/cache";
import { createWorkspaceDb, type WorkspaceDb } from "../lib/db";
import { buildEscPosReceipt } from "../lib/escpos";
import {
	midtransNotificationSignature,
	midtransSnapUrl,
	resolveMidtransSettings,
} from "../lib/midtrans";
import {
	calculateCategoryPromotionDiscount,
	hasRemainingQuota,
} from "../lib/promotionCategoryQuota";
import { isCustomerEligible } from "../lib/promotionCustomerTargeting";
import {
	calculateBogoDiscount,
	calculateProductPromotionDiscount,
} from "../lib/promotionRules";
import { isPromotionActiveNow } from "../lib/promotionSchedule";
import { created, fail, ok } from "../lib/response";
import { calculateTaxAndServiceCharge } from "../lib/tax";
import { findOrderWorkspaces } from "../lib/workspace";
import {
	hasPermission,
	requireAuth,
	requirePermission,
} from "../middleware/auth";
import { requireIdempotency } from "../middleware/idempotency";
import type { AppEnv } from "../types";
import { CASH_METHOD_ID } from "./shifts";

export const orderRoutes = new Hono<AppEnv>();

async function loadTaxSettings(db: WorkspaceDb): Promise<TaxSettings> {
	const [row] = await db
		.select()
		.from(schema.settings)
		.where(eq(schema.settings.key, "tax"))
		.limit(1);
	if (!row) return DEFAULT_TAX_SETTINGS;
	try {
		const parsed = taxSettings.safeParse(JSON.parse(row.value) as unknown);
		return parsed.success ? parsed.data : DEFAULT_TAX_SETTINGS;
	} catch {
		return DEFAULT_TAX_SETTINGS;
	}
}

function constantTimeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

// Payment decides the drawer (#429): keep the creation shift only while it is still open.
const keepOpenShift = sql`(SELECT id FROM shifts WHERE id = orders.shift_id AND status = 'open')`;

/**
 * Midtrans payment notification webhook (unauthenticated, verified via SHA-512 signature_key).
 */
orderRoutes.post("/midtrans-notification", async (c) => {
	const parsed = midtransNotification.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Invalid Midtrans notification payload", 400);
	}
	const body = parsed.data;

	// The notification has no session, so resolve its workspace from the order number.
	const owners = await findOrderWorkspaces(c.env.DB, body.order_id);
	const [owner] = owners;
	if (!owner) return fail(c, "Order not found", 404);
	if (owners.length > 1) return fail(c, "Order reference is ambiguous", 409);
	c.set("workspaceId", owner);
	const db = createWorkspaceDb(c);
	const [midtransSettings] = await db
		.select({ value: schema.settings.value })
		.from(schema.settings)
		.where(eq(schema.settings.key, "midtrans"))
		.limit(1);
	const settings = await resolveMidtransSettings(
		midtransSettings?.value,
		c.env.MIDTRANS_SERVER_KEY,
		c.env.BETTER_AUTH_SECRET,
		c.env.MIDTRANS_IS_PRODUCTION,
	);
	if (settings.decryptionFailed) {
		return fail(
			c,
			"Midtrans server key could not be decrypted. Update it in settings.",
			500,
		);
	}
	if (!settings.serverKey) {
		return fail(c, "Midtrans is not configured", 501);
	}

	const expectedSig = await midtransNotificationSignature(
		body.order_id,
		body.status_code,
		body.gross_amount,
		settings.serverKey,
	);
	if (!constantTimeEqual(expectedSig, body.signature_key.toLowerCase())) {
		return fail(c, "Invalid Midtrans signature", 403);
	}

	const [order] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.orderNumber, body.order_id))
		.limit(1);
	if (!order) return fail(c, "Order not found", 404);

	if (Math.round(Number(body.gross_amount)) !== order.netTotal) {
		return fail(c, "Gross amount mismatch", 400);
	}

	const isSettled =
		body.transaction_status === "settlement" ||
		(body.transaction_status === "capture" && body.fraud_status === "accept");

	if (isSettled && order.status !== "paid") {
		const [updated] = await db
			.update(schema.orders)
			.set({
				status: "paid",
				shiftId: keepOpenShift,
				updatedAt: new Date().toISOString(),
			})
			.where(
				and(
					eq(schema.orders.id, order.id),
					inArray(schema.orders.status, ["open", "in_progress", "ready"]),
				),
			)
			.returning();

		if (updated) {
			logActivity(c, {
				action: "PROCESS_PAYMENT",
				entity: "ORDER",
				entityId: order.id,
				details: {
					orderNumber: order.orderNumber,
					via: "midtrans-notification",
					netTotal: order.netTotal,
				},
			});
		}
	}

	return ok(c, { received: true }, "Notification processed");
});

orderRoutes.use("*", requireAuth, requirePermission("pos.use"));

const CLIENT_TIME_FUTURE_MS = 5 * 60_000;
const CLIENT_TIME_MAX_AGE_MS = 24 * 3_600_000;

orderRoutes.post("/", requireIdempotency, async (c) => {
	const user = c.get("user");
	const body = await c.req.json().catch(() => null);
	const parsed = orderCreate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	const { clientOrderId } = parsed.data;

	// Same clientOrderId resent (e.g. Idempotency-Key expired): return the existing order.
	const findExisting = async () => {
		if (!clientOrderId) return null;
		const [existing] = await db
			.select()
			.from(schema.orders)
			.where(eq(schema.orders.clientOrderId, clientOrderId))
			.limit(1);
		return existing ?? null;
	};
	const replay = async (existing: typeof schema.orders.$inferSelect) => {
		if (existing.userId !== user.id)
			return fail(c, "clientOrderId already used", 409);
		const items = await db
			.select()
			.from(schema.orderItems)
			.where(eq(schema.orderItems.orderId, existing.id));
		return ok(c, { ...existing, items }, "Order already created");
	};
	const existing = await findExisting();
	if (existing) return replay(existing);

	let clientCreatedAt: string | null = null;
	if (parsed.data.clientCreatedAt) {
		const t = Date.parse(parsed.data.clientCreatedAt);
		const nowMs = Date.now();
		if (t > nowMs + CLIENT_TIME_FUTURE_MS)
			return fail(c, "clientCreatedAt is in the future", 400);
		if (t < nowMs - CLIENT_TIME_MAX_AGE_MS)
			return fail(c, "clientCreatedAt is older than 24 hours", 400);
		// Same format as created_at ("YYYY-MM-DD HH:MM:SS" UTC) so it compares and groups alike.
		clientCreatedAt = new Date(t).toISOString().slice(0, 19).replace("T", " ");
	}

	if (parsed.data.customerId) {
		const [customer] = await db
			.select({ id: schema.customers.id })
			.from(schema.customers)
			.where(eq(schema.customers.id, parsed.data.customerId))
			.limit(1);
		if (!customer) {
			return fail(c, `Customer ${parsed.data.customerId} not found`, 404);
		}
	}

	const orderId = crypto.randomUUID();
	const orderNumber = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
	const now = new Date().toISOString();

	let grossTotal = 0;
	const itemRows: Array<typeof schema.orderItems.$inferInsert> = [];
	const optionRows: Array<typeof schema.orderItemOptions.$inferInsert> = [];
	const stockDeductions: Array<{
		productId: string;
		quantity: number;
	}> = [];

	// One roundtrip for all product and option lookups (D1 batch of single-param
	// SELECTs: no bound-parameter limit however many lines the order has).
	const productIds = [...new Set(parsed.data.items.map((i) => i.productId))];
	const optionIds = [
		...new Set(parsed.data.items.flatMap((i) => i.optionIds ?? [])),
	];
	const lookups = [
		...productIds.map((pid) =>
			db
				.select()
				.from(schema.products)
				.where(eq(schema.products.id, pid))
				.limit(1),
		),
		...optionIds.map((optId) =>
			db
				.select()
				.from(schema.productOptions)
				.where(eq(schema.productOptions.id, optId))
				.limit(1),
		),
	];
	const found = (await db.batch(
		lookups as [(typeof lookups)[0], ...typeof lookups],
	)) as unknown[][];
	const productById = new Map(
		productIds.map((pid, i) => [
			pid,
			found[i]?.[0] as typeof schema.products.$inferSelect | undefined,
		]),
	);
	const optionById = new Map(
		optionIds.map((optId, i) => [
			optId,
			found[productIds.length + i]?.[0] as
				| typeof schema.productOptions.$inferSelect
				| undefined,
		]),
	);

	for (const item of parsed.data.items) {
		const product = productById.get(item.productId);

		if (!product || product.deletedAt) {
			return fail(c, `Product ${item.productId} not found`, 404);
		}
		if (product.stock < item.quantity) {
			return fail(c, `Insufficient stock for ${product.name}`, 409);
		}

		let optionsPrice = 0;
		const orderItemId = crypto.randomUUID();

		if (item.optionIds?.length) {
			const groupCounts = new Map<string, number>();
			for (const optId of item.optionIds) {
				const opt = optionById.get(optId);
				if (!opt || opt.productId !== product.id || opt.deletedAt) {
					return fail(
						c,
						`Product option ${optId} not found for product ${product.id}`,
						400,
					);
				}
				if (
					opt.stock !== null &&
					opt.stock !== undefined &&
					opt.stock < item.quantity
				) {
					return fail(c, `Insufficient stock for option ${opt.name}`, 409);
				}
				const group = opt.groupName || "default";
				const nextCount = (groupCounts.get(group) ?? 0) + 1;
				if (opt.maxSelect && nextCount > opt.maxSelect) {
					return fail(c, `Too many options selected for group ${group}`, 400);
				}
				groupCounts.set(group, nextCount);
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
			note: item.note || null,
		});

		stockDeductions.push({
			productId: product.id,
			quantity: item.quantity,
		});
	}

	const tax = calculateTaxAndServiceCharge(
		grossTotal,
		await loadTaxSettings(db),
	);

	const batchOps = [
		// Interleave UPDATE + history so repeated products get cumulative prev/new
		...stockDeductions.flatMap((d) => [
			db
				.update(schema.products)
				.set({
					stock: sql`${schema.products.stock} - ${d.quantity}`,
					updatedAt: now,
				})
				.where(eq(schema.products.id, d.productId)),
			db.insert(schema.stockHistory).values({
				id: crypto.randomUUID(),
				productId: d.productId,
				userId: user.id,
				changeAmount: -d.quantity,
				previousStock: sql`(SELECT stock FROM products WHERE id = ${d.productId}) + ${d.quantity}`,
				newStock: sql`(SELECT stock FROM products WHERE id = ${d.productId})`,
				reason: `Order ${orderNumber}`,
			}),
		]),
		db
			.insert(schema.orders)
			.values({
				id: orderId,
				orderNumber,
				userId: user.id,
				customerId: parsed.data.customerId,
				shiftId: sql`(SELECT id FROM shifts WHERE user_id = ${user.id} AND workspace_id = ${db.workspaceId} AND status = 'open' LIMIT 1)`,
				type: parsed.data.type,
				status: "open",
				grossTotal,
				discountAmount: 0,
				taxAmount: tax.taxAmount,
				serviceChargeAmount: tax.serviceChargeAmount,
				netTotal: tax.grandTotal,
				clientCreatedAt,
				clientOrderId,
			})
			.returning(),
		db.insert(schema.orderItems).values(itemRows),
		...(optionRows.length > 0
			? [db.insert(schema.orderItemOptions).values(optionRows)]
			: []),
	];

	// D1 batch is one transaction: the DB trigger on products.stock < 0 aborts
	// and rolls back the whole batch (order, items, history, other deductions)
	// when a concurrent order already took the stock.
	let results: unknown[];
	try {
		results = await db.batch(
			batchOps as [(typeof batchOps)[0], ...typeof batchOps],
		);
	} catch (err) {
		if (
			String(err).includes("insufficient stock") ||
			String((err as Error)?.cause).includes("insufficient stock")
		) {
			return fail(c, "Insufficient stock", 409);
		}
		// Concurrent request with the same clientOrderId won the unique index; batch rolled back.
		if (clientOrderId && String(err).includes("client_order_id")) {
			const raced = await findExisting();
			if (raced) return replay(raced);
		}
		throw err;
	}

	const [order] = results[stockDeductions.length * 2] as Array<
		typeof schema.orders.$inferSelect
	>;

	logActivity(c, {
		action: "CREATE",
		entity: "ORDER",
		entityId: orderId,
		details: { orderNumber, netTotal: order?.netTotal },
	});
	return created(c, { ...order, items: itemRows }, "Order created");
});

orderRoutes.get("/", async (c) => {
	const db = createWorkspaceDb(c);
	const rows: Order[] = await db
		.select()
		.from(schema.orders)
		.orderBy(desc(schema.orders.createdAt))
		.limit(100);
	if (rows.length === 0) return ok(c, []);

	const orderIds = rows.map((order) => order.id);
	const items: OrderItem[] = [];
	for (let i = 0; i < orderIds.length; i += 50) {
		const chunk: OrderItem[] = await db
			.select()
			.from(schema.orderItems)
			.where(inArray(schema.orderItems.orderId, orderIds.slice(i, i + 50)))
			.orderBy(asc(schema.orderItems.id));
		items.push(...chunk);
	}
	const itemsByOrderId = new Map<string, OrderItem[]>();
	for (const item of items) {
		const orderItems = itemsByOrderId.get(item.orderId) ?? [];
		orderItems.push(item);
		itemsByOrderId.set(item.orderId, orderItems);
	}

	const orders: OrderWithItems[] = rows.map((order) => ({
		...order,
		items: itemsByOrderId.get(order.id) ?? [],
	}));
	return ok(c, orders);
});

orderRoutes.get("/:id", async (c) => {
	const id = c.req.param("id");
	const db = createWorkspaceDb(c);
	const [order] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.id, id))
		.limit(1);
	if (!order) return fail(c, "Order not found", 404);

	const items: OrderItem[] = await db
		.select()
		.from(schema.orderItems)
		.where(eq(schema.orderItems.orderId, id));
	return ok(c, { ...order, items });
});

const PAYABLE_STATUSES = [
	"open",
	"in_progress",
	"ready",
] as const satisfies readonly OrderStatus[];

/**
 * Order-level discount in whole rupiah, integers only. Percentage rounds DOWN
 * (the shop never gives away a fraction of a rupiah); gross * value stays far
 * below 2^53 for any realistic order, so the float multiply is exact.
 * Capped by maxDiscountAmount, and never above gross (net never below 0).
 */
function computeDiscount(
	promo: typeof schema.promotions.$inferSelect,
	gross: number,
): number {
	let discount =
		promo.discountType === "percentage"
			? Math.floor((gross * promo.discountValue) / 100)
			: promo.discountValue;
	if (promo.discountType === "percentage" && promo.maxDiscountAmount != null) {
		discount = Math.min(discount, promo.maxDiscountAmount);
	}
	return Math.min(discount, gross);
}

/**
 * Splits the order discount over the lines pro rata (floor), then hands the
 * leftover rupiah out one by one so line discounts sum exactly to `discount`
 * (product reports sum order_items.net_subtotal). BigInt: discount * subtotal
 * can exceed 2^53.
 */
function splitDiscount(subtotals: number[], discount: number): number[] {
	const gross = subtotals.reduce((a, b) => a + b, 0);
	if (discount === 0 || gross === 0) return subtotals.map(() => 0);
	const shares = subtotals.map((s) =>
		Number((BigInt(discount) * BigInt(s)) / BigInt(gross)),
	);
	let rest = discount - shares.reduce((a, b) => a + b, 0);
	while (rest > 0) {
		for (let i = 0; i < shares.length && rest > 0; i++) {
			if ((shares[i] ?? 0) < (subtotals[i] ?? 0)) {
				shares[i] = (shares[i] ?? 0) + 1;
				rest--;
			}
		}
	}
	return shares;
}

orderRoutes.post("/:id/apply-promotion", async (c) => {
	const id = c.req.param("id");
	const rawBody = await c.req.json().catch(() => null);
	const parsed = orderApplyPromotion.safeParse(rawBody);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { promotionId } = parsed.data;

	const db = createWorkspaceDb(c);
	// One roundtrip for order, lines and promotion.
	const reads = [
		db.select().from(schema.orders).where(eq(schema.orders.id, id)).limit(1),
		db
			.select()
			.from(schema.orderItems)
			.where(eq(schema.orderItems.orderId, id)),
		db
			.select()
			.from(schema.promotions)
			.where(eq(schema.promotions.id, promotionId ?? "")) // "" matches nothing
			.limit(1),
	] as const;
	const [orderRows, items, promoRows] = (await db.batch(reads)) as [
		Array<typeof schema.orders.$inferSelect>,
		Array<typeof schema.orderItems.$inferSelect>,
		Array<typeof schema.promotions.$inferSelect>,
	];
	const order = orderRows[0];
	if (!order) return fail(c, "Order not found", 404);
	if (!(PAYABLE_STATUSES as readonly string[]).includes(order.status)) {
		return fail(
			c,
			`Promotion cannot be changed in status '${order.status}'`,
			400,
		);
	}

	let promo: typeof schema.promotions.$inferSelect | undefined;
	if (promotionId !== null) {
		promo = promoRows[0];
		if (!promo || promo.deletedAt) return fail(c, "Promotion not found", 404);
		if (!promo.isActive) return fail(c, "Promotion is not active", 400);
		const now = Date.now();
		// ponytail: date-only end_date counts through the end of that UTC day.
		const end = promo.endDate && Date.parse(promo.endDate);
		const endMs = end && promo.endDate?.length === 10 ? end + 86_400_000 : end;
		if (promo.startDate && now < Date.parse(promo.startDate))
			return fail(c, "Promotion has not started", 400);
		if (endMs && now >= endMs) return fail(c, "Promotion has expired", 400);
		if (
			!hasRemainingQuota({
				usageLimit: promo.usageLimit,
				usedCount: promo.usedCount,
			})
		) {
			return fail(c, "Promotion usage limit reached", 400);
		}
		if (promo.daysOfWeek || promo.startTime || promo.endTime) {
			let daysOfWeek: number[] | undefined;
			if (promo.daysOfWeek) {
				try {
					const rawDays = JSON.parse(promo.daysOfWeek);
					if (Array.isArray(rawDays)) {
						daysOfWeek = rawDays.map(Number).filter(Number.isFinite);
					}
				} catch {
					return fail(c, "Promotion schedule is misconfigured", 400);
				}
			}
			if (
				!isPromotionActiveNow(
					{
						daysOfWeek,
						startTime: promo.startTime ?? undefined,
						endTime: promo.endTime ?? undefined,
					},
					new Date(now),
				)
			) {
				return fail(c, "Promotion is not active right now", 400);
			}
		}
		if (promo.targetCustomerIds || promo.targetCustomerGroupIds) {
			if (
				!isCustomerEligible(
					{
						targetCustomerIds: promo.targetCustomerIds,
						targetCustomerGroupIds: promo.targetCustomerGroupIds,
					},
					order.customerId,
					null,
				)
			) {
				return fail(c, "Promotion is not eligible for this customer", 400);
			}
		}
		if (order.grossTotal < promo.minOrderAmount) {
			return fail(
				c,
				`Order total is below the promotion minimum of ${promo.minOrderAmount}`,
				400,
			);
		}
	}

	let discount = 0;
	if (promo) {
		const cartLines = items.map((i) => ({
			productId: i.productId,
			unitPrice: i.priceAtSale,
			quantity: i.quantity,
		}));
		let parsedProductIds: string[] | null = null;
		if (promo.targetProductIds) {
			try {
				const raw = JSON.parse(promo.targetProductIds);
				if (Array.isArray(raw)) {
					parsedProductIds = raw.map(String);
				}
			} catch {
				return fail(c, "Promotion product targeting is misconfigured", 400);
			}
		}
		let parsedCategoryIds: string[] | null = null;
		if (promo.targetCategoryIds) {
			try {
				const raw = JSON.parse(promo.targetCategoryIds);
				if (Array.isArray(raw)) {
					parsedCategoryIds = raw.map(String);
				}
			} catch {
				return fail(c, "Promotion category targeting is misconfigured", 400);
			}
		}

		if (
			promo.buyProductId &&
			promo.buyQuantity &&
			promo.freeProductId &&
			promo.freeQuantity
		) {
			discount = calculateBogoDiscount(cartLines, {
				buyProductId: promo.buyProductId,
				buyQuantity: promo.buyQuantity,
				freeProductId: promo.freeProductId,
				freeQuantity: promo.freeQuantity,
				maxDiscountAmount: promo.maxDiscountAmount,
			});
		} else if (parsedProductIds && parsedProductIds.length > 0) {
			discount = calculateProductPromotionDiscount(cartLines, {
				discountType: promo.discountType,
				discountValue: promo.discountValue,
				maxDiscountAmount: promo.maxDiscountAmount,
				minOrderAmount: promo.minOrderAmount,
				targetProductIds: parsedProductIds,
			});
		} else if (parsedCategoryIds && parsedCategoryIds.length > 0) {
			const productIds = Array.from(new Set(items.map((i) => i.productId)));
			const productRows =
				productIds.length > 0
					? await db
							.select({
								id: schema.products.id,
								categoryId: schema.products.categoryId,
							})
							.from(schema.products)
							.where(inArray(schema.products.id, productIds))
					: [];
			const categoryByProduct = new Map(
				productRows.map((p) => [p.id, p.categoryId]),
			);
			discount = calculateCategoryPromotionDiscount(
				items.map((i) => ({
					categoryId: categoryByProduct.get(i.productId) ?? null,
					unitPrice: i.priceAtSale,
					quantity: i.quantity,
				})),
				parsedCategoryIds,
				promo.discountType,
				promo.discountValue,
				promo.maxDiscountAmount,
			);
		} else {
			discount = computeDiscount(promo, order.grossTotal);
		}
	}
	const tax = calculateTaxAndServiceCharge(
		Math.max(0, order.grossTotal - discount),
		await loadTaxSettings(db),
	);
	const shares = splitDiscount(
		items.map((i) => i.subtotal),
		discount,
	);
	const lines = items.map((item, i) => ({
		...item,
		discountAmount: shares[i] ?? 0,
		netSubtotal: item.subtotal - (shares[i] ?? 0),
	}));
	const stillOpen = sql`EXISTS (SELECT 1 FROM orders WHERE id = ${id} AND status IN ('open', 'in_progress', 'ready'))`;
	const writes = [
		db
			.update(schema.orders)
			.set({
				appliedPromotionId: promo?.id ?? null,
				discountAmount: discount,
				taxAmount: tax.taxAmount,
				serviceChargeAmount: tax.serviceChargeAmount,
				netTotal: tax.grandTotal,
				updatedAt: new Date().toISOString(),
			})
			.where(
				and(
					eq(schema.orders.id, id),
					inArray(schema.orders.status, [...PAYABLE_STATUSES]),
				),
			)
			.returning(),
		...lines.map((line) =>
			db
				.update(schema.orderItems)
				.set({
					discountAmount: line.discountAmount,
					netSubtotal: line.netSubtotal,
				})
				.where(and(eq(schema.orderItems.id, line.id), stillOpen)),
		),
		...(promo && order.appliedPromotionId !== promo.id
			? [
					db
						.update(schema.promotions)
						.set({
							usedCount: sql`${schema.promotions.usedCount} + 1`,
						})
						.where(and(eq(schema.promotions.id, promo.id), stillOpen)),
				]
			: []),
	];
	const [[updated]] = (await db.batch(
		writes as [(typeof writes)[0], ...typeof writes],
	)) as [Array<typeof schema.orders.$inferSelect>];
	// Paid/cancelled between the read and the write: nothing was changed.
	if (!updated) return fail(c, "Order status conflict", 409);

	logActivity(c, {
		action: "UPDATE",
		entity: "ORDER",
		entityId: id,
		details: {
			orderNumber: updated.orderNumber,
			promotionId: promo?.id ?? null,
			discountAmount: discount,
			netTotal: updated.netTotal,
		},
	});
	return ok(
		c,
		{
			...updated,
			items: lines,
		},
		promo ? "Promotion applied" : "Promotion removed",
	);
});

orderRoutes.post("/:id/pay/manual", requireIdempotency, async (c) => {
	const id = c.req.param("id");
	const rawBody = await c.req.json().catch(() => ({}));
	const parsed = payManual.safeParse(rawBody);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	const now = new Date().toISOString();
	const methodId = parsed.data.paymentMethodId ?? 1;
	const [method] = await db
		.select({
			id: schema.paymentMethods.id,
			type: schema.paymentMethods.type,
			isActive: schema.paymentMethods.isActive,
		})
		.from(schema.paymentMethods)
		.where(eq(schema.paymentMethods.id, methodId))
		.limit(1);
	if (!method) return fail(c, "Payment method not found", 404);
	if (!method.isActive) return fail(c, "Payment method is not active", 400);
	// Payer's own open shift, else the creation shift if still open, else NULL.
	const payShift = sql`coalesce((SELECT id FROM shifts WHERE user_id = ${c.get("user").id} AND workspace_id = ${db.workspaceId} AND status = 'open'), ${keepOpenShift})`;
	// Cash needs a drawer (#489): same guarded UPDATE, so it cannot race /shifts/end.
	const needsShift = method.type === "cash" || methodId === CASH_METHOD_ID;
	// Happy path is one guarded UPDATE (status, cash >= total, change computed in SQL).
	// Only when it matches nothing do we read the order to pick the exact error.
	const [updated] = await db
		.update(schema.orders)
		.set({
			status: "paid",
			paymentMethodId: methodId,
			shiftId: payShift,
			cashReceived: sql`coalesce(${parsed.data.cashReceived ?? null}, ${schema.orders.netTotal})`,
			changeDue: sql`coalesce(${parsed.data.cashReceived ?? null}, ${schema.orders.netTotal}) - ${schema.orders.netTotal}`,
			updatedAt: now,
		})
		.where(
			and(
				eq(schema.orders.id, id),
				inArray(schema.orders.status, ["open", "in_progress", "ready"]),
				sql`coalesce(${parsed.data.cashReceived ?? null}, ${schema.orders.netTotal}) >= ${schema.orders.netTotal}`,
				needsShift ? sql`${payShift} IS NOT NULL` : undefined,
			),
		)
		.returning();

	if (!updated) {
		const [order] = await db
			.select()
			.from(schema.orders)
			.where(eq(schema.orders.id, id))
			.limit(1);
		if (!order) return fail(c, "Order not found", 404);
		if (
			order.status === "paid" ||
			order.status === "cancelled" ||
			order.status === "refunded"
		) {
			return fail(c, `Order cannot be paid in status '${order.status}'`, 400);
		}
		if ((parsed.data.cashReceived ?? order.netTotal) < order.netTotal) {
			return fail(c, "Cash received is less than net total", 400);
		}
		if (needsShift) {
			const [row] = await db
				.select({ shift: payShift })
				.from(schema.orders)
				.where(eq(schema.orders.id, id));
			if (!row?.shift) {
				return fail(c, "Open a shift before accepting cash payment", 409, {
					code: "SHIFT_REQUIRED",
				});
			}
		}
		return fail(c, "Order payment conflict", 409);
	}

	logActivity(c, {
		action: "PROCESS_PAYMENT",
		entity: "ORDER",
		entityId: id,
		details: {
			orderNumber: updated.orderNumber,
			paymentMethodId: updated.paymentMethodId,
			netTotal: updated.netTotal,
		},
	});
	return ok(c, updated, "Payment confirmed");
});

/**
 * Optional Midtrans Snap payment initiation.
 * Uses the workspace key, falling back to MIDTRANS_SERVER_KEY.
 * Cash and static QRIS payments work without any API key via /pay/manual.
 */
orderRoutes.post("/:id/pay/midtrans", async (c) => {
	const db = createWorkspaceDb(c);
	const [midtransSettings] = await db
		.select({ value: schema.settings.value })
		.from(schema.settings)
		.where(eq(schema.settings.key, "midtrans"))
		.limit(1);
	const settings = await resolveMidtransSettings(
		midtransSettings?.value,
		c.env.MIDTRANS_SERVER_KEY,
		c.env.BETTER_AUTH_SECRET,
		c.env.MIDTRANS_IS_PRODUCTION,
	);
	if (settings.decryptionFailed) {
		return fail(
			c,
			"Midtrans server key could not be decrypted. Update it in settings.",
			500,
		);
	}
	if (!settings.serverKey) {
		return fail(
			c,
			"Midtrans is not configured (MIDTRANS_SERVER_KEY not set). Use /pay/manual for cash or static QRIS.",
			501,
		);
	}

	const id = c.req.param("id");
	const [order] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.id, id))
		.limit(1);
	if (!order) return fail(c, "Order not found", 404);
	if (order.status === "paid") return fail(c, "Order already paid", 400);

	const snapUrl = midtransSnapUrl(settings.isProduction);
	const authHeader = `Basic ${btoa(`${settings.serverKey}:`)}`;
	const res = await fetch(snapUrl, {
		method: "POST",
		signal: AbortSignal.timeout(10_000),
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

	const snapData = (await res.json()) as MidtransSnap;
	logActivity(c, {
		action: "PROCESS_PAYMENT",
		entity: "ORDER",
		entityId: id,
		details: {
			orderNumber: order.orderNumber,
			via: "midtrans-snap",
			netTotal: order.netTotal,
		},
	});
	return ok(c, snapData, "Midtrans Snap token created");
});

const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
	open: ["in_progress", "ready", "cancelled"],
	in_progress: ["ready", "cancelled"],
	ready: ["cancelled"],
	paid: ["refunded"],
	cancelled: [],
	refunded: [],
};

orderRoutes.post("/:id/update-status", async (c) => {
	const id = c.req.param("id");
	const rawBody = await c.req.json().catch(() => null);
	const parsed = orderUpdateStatus.safeParse(rawBody);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const targetStatus = parsed.data.status;
	if (targetStatus === "refunded") {
		const user = c.get("user");
		if (!hasPermission(user, "order.refund")) {
			return fail(c, "Forbidden: requires order.refund permission", 403);
		}
	}

	const db = createWorkspaceDb(c);
	const [existing] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.id, id))
		.limit(1);
	if (!existing) return fail(c, "Order not found", 404);

	const allowed = ORDER_TRANSITIONS[existing.status] ?? [];
	if (!allowed.includes(targetStatus)) {
		return fail(
			c,
			`Invalid status transition from '${existing.status}' to '${targetStatus}'`,
			400,
		);
	}

	const [updated] = await db
		.update(schema.orders)
		.set({ status: targetStatus, updatedAt: new Date().toISOString() })
		.where(
			and(eq(schema.orders.id, id), eq(schema.orders.status, existing.status)),
		)
		.returning();
	if (!updated) return fail(c, "Order status conflict", 409);

	logActivity(c, {
		action: targetStatus === "cancelled" ? "CANCEL" : "UPDATE",
		entity: "ORDER",
		entityId: id,
		details: {
			orderNumber: updated.orderNumber,
			from: existing.status,
			to: targetStatus,
		},
	});
	return ok(c, updated, "Order status updated");
});

orderRoutes.post("/:id/cancel", async (c) => {
	const id = c.req.param("id");
	const parsed = orderCancel.safeParse(await c.req.json().catch(() => ({})));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const body = parsed.data;

	const db = createWorkspaceDb(c);
	if (body.cancellationReasonId !== undefined) {
		const [reason] = await db
			.select({ id: schema.cancellationReasons.id })
			.from(schema.cancellationReasons)
			.where(
				and(
					eq(schema.cancellationReasons.id, body.cancellationReasonId),
					eq(schema.cancellationReasons.isActive, true),
				),
			)
			.limit(1);
		if (!reason)
			return fail(c, "Cancellation reason not found or inactive", 400);
	}
	const [existing] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.id, id))
		.limit(1);
	if (!existing) return fail(c, "Order not found", 404);

	if (existing.status === "cancelled" || existing.status === "refunded") {
		return fail(c, `Order is already '${existing.status}'`, 400);
	}
	if (existing.status === "paid") {
		const user = c.get("user");
		if (!hasPermission(user, "order.cancel")) {
			return fail(
				c,
				"Forbidden: requires order.cancel permission to cancel a paid order",
				403,
			);
		}
	}

	const items = await db
		.select()
		.from(schema.orderItems)
		.where(eq(schema.orderItems.orderId, id));
	const now = new Date().toISOString();

	const [updated] = await db
		.update(schema.orders)
		.set({
			status: "cancelled",
			cancellationReasonId: body.cancellationReasonId,
			cancellationNotes: body.cancellationNotes,
			updatedAt: now,
		})
		.where(
			and(eq(schema.orders.id, id), eq(schema.orders.status, existing.status)),
		)
		.returning();
	if (!updated) return fail(c, "Order status conflict", 409);

	if (items.length > 0) {
		const userId = c.get("user").id;
		const restock = items.flatMap((item) => [
			db
				.update(schema.products)
				.set({
					stock: sql`${schema.products.stock} + ${item.quantity}`,
					updatedAt: now,
				})
				.where(eq(schema.products.id, item.productId)),
			db.insert(schema.stockHistory).values({
				id: crypto.randomUUID(),
				productId: item.productId,
				userId,
				changeAmount: item.quantity,
				previousStock: sql`(SELECT stock FROM products WHERE id = ${item.productId}) - ${item.quantity}`,
				newStock: sql`(SELECT stock FROM products WHERE id = ${item.productId})`,
				reason: `Cancel ${updated.orderNumber}`,
			}),
		]);
		await db.batch(restock as [(typeof restock)[0], ...typeof restock]);
	}

	logActivity(c, {
		action: "CANCEL",
		entity: "ORDER",
		entityId: id,
		details: {
			orderNumber: updated.orderNumber,
			cancellationReasonId: updated.cancellationReasonId,
		},
	});
	return ok(c, updated, "Order cancelled");
});

orderRoutes.post(
	"/:id/refund",
	requirePermission("order.refund"),
	async (c) => {
		const id = c.req.param("id");
		const parsed = z
			.object({
				cancellationReasonId: z.number().int().positive().optional(),
				cancellationNotes: z.string().trim().max(500).optional(),
				reason: z.string().trim().min(1).max(500).optional(),
			})
			.refine(
				(d) => d.cancellationReasonId !== undefined || d.reason !== undefined,
				{ message: "Either cancellationReasonId or reason is required" },
			)
			.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const body = parsed.data;
		const notes = body.cancellationNotes ?? body.reason;

		const db = createWorkspaceDb(c);
		if (body.cancellationReasonId !== undefined) {
			const [reason] = await db
				.select({ id: schema.cancellationReasons.id })
				.from(schema.cancellationReasons)
				.where(
					and(
						eq(schema.cancellationReasons.id, body.cancellationReasonId),
						eq(schema.cancellationReasons.isActive, true),
					),
				)
				.limit(1);
			if (!reason)
				return fail(c, "Cancellation reason not found or inactive", 400);
		}

		const [existing] = await db
			.select()
			.from(schema.orders)
			.where(eq(schema.orders.id, id))
			.limit(1);
		if (!existing) return fail(c, "Order not found", 404);
		if (existing.status !== "paid") {
			return fail(
				c,
				`Only paid orders can be refunded (current status: '${existing.status}')`,
				400,
			);
		}

		const items = await db
			.select()
			.from(schema.orderItems)
			.where(eq(schema.orderItems.orderId, id));
		const now = new Date().toISOString();

		const [updated] = await db
			.update(schema.orders)
			.set({
				status: "refunded",
				cancellationReasonId: body.cancellationReasonId,
				cancellationNotes: notes,
				updatedAt: now,
			})
			.where(and(eq(schema.orders.id, id), eq(schema.orders.status, "paid")))
			.returning();
		if (!updated) return fail(c, "Order status conflict", 409);

		if (items.length > 0) {
			const userId = c.get("user").id;
			const restock = items.flatMap((item) => [
				db
					.update(schema.products)
					.set({
						stock: sql`${schema.products.stock} + ${item.quantity}`,
						updatedAt: now,
					})
					.where(eq(schema.products.id, item.productId)),
				db.insert(schema.stockHistory).values({
					id: crypto.randomUUID(),
					productId: item.productId,
					userId,
					changeAmount: item.quantity,
					previousStock: sql`(SELECT stock FROM products WHERE id = ${item.productId}) - ${item.quantity}`,
					newStock: sql`(SELECT stock FROM products WHERE id = ${item.productId})`,
					reason: `Refund ${updated.orderNumber}`,
				}),
			]);
			await db.batch(restock as [(typeof restock)[0], ...typeof restock]);
		}

		logActivity(c, {
			action: "UPDATE",
			entity: "ORDER",
			entityId: id,
			details: {
				status: "refunded",
				orderNumber: updated.orderNumber,
				cancellationReasonId: updated.cancellationReasonId,
			},
		});
		return ok(c, updated, "Order refunded");
	},
);

/**
 * Web Bluetooth Print Data endpoint:
 * Returns ESC/POS binary commands (base64) + structured receipt data.
 */
orderRoutes.get("/:id/print-data", async (c) => {
	const id = c.req.param("id");
	const db = createWorkspaceDb(c);
	const [order] = await db
		.select()
		.from(schema.orders)
		.where(eq(schema.orders.id, id))
		.limit(1);
	if (!order) return fail(c, "Order not found", 404);

	const items = await db
		.select()
		.from(schema.orderItems)
		.where(eq(schema.orderItems.orderId, id));
	const branding = await getCachedJson<{
		storeName?: string;
		storeAddress?: string;
		storePhone?: string;
		receiptHeader?: string;
		receiptFooter?: string;
		showLogo?: boolean;
		showCashier?: boolean;
		showOrderNumber?: boolean;
	}>(c.env.KV, `settings:${c.get("workspaceId")}:branding`);

	const user = c.get("user");
	const printable = {
		orderNumber: order.orderNumber,
		createdAt: order.createdAt,
		type: order.type,
		cashierName: user.name,
		storeName: branding?.storeName ?? c.env.APP_NAME ?? "LokaKas",
		storeAddress: branding?.storeAddress,
		storePhone: branding?.storePhone,
		receiptHeader: branding?.receiptHeader,
		receiptFooter: branding?.receiptFooter,
		showLogo: branding?.showLogo ?? true,
		showCashier: branding?.showCashier ?? true,
		showOrderNumber: branding?.showOrderNumber ?? true,
		items: items.map((i) => ({
			name: i.productName,
			quantity: i.quantity,
			priceAtSale: i.priceAtSale,
			netSubtotal: i.netSubtotal,
		})),
		grossTotal: order.grossTotal,
		discountAmount: order.discountAmount,
		taxAmount: order.taxAmount,
		serviceChargeAmount: order.serviceChargeAmount,
		netTotal: order.netTotal,
		cashReceived: order.cashReceived,
		changeDue: order.changeDue,
		paymentMethod: order.paymentMethodId
			? `Method #${order.paymentMethodId}`
			: "Tunai",
	};

	const escpos = buildEscPosReceipt(printable);
	return ok(c, { ...printable, ...escpos }, "Print data ready");
});

const kitchenStatusSchema = z.object({
	kitchenStatus: z.enum(["pending", "preparing", "ready", "served"]),
});

orderRoutes.patch("/:id/items/:itemId/kitchen-status", async (c) => {
	const orderId = c.req.param("id");
	const itemId = c.req.param("itemId");
	const parsed = kitchenStatusSchema.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	}

	const db = createWorkspaceDb(c);
	const [existing] = await db
		.select()
		.from(schema.orderItems)
		.where(
			and(
				eq(schema.orderItems.id, itemId),
				eq(schema.orderItems.orderId, orderId),
			),
		)
		.limit(1);
	if (!existing) return fail(c, "Order item not found", 404);

	const [updated] = await db
		.update(schema.orderItems)
		.set({ kitchenStatus: parsed.data.kitchenStatus })
		.where(
			and(
				eq(schema.orderItems.id, itemId),
				eq(schema.orderItems.orderId, orderId),
			),
		)
		.returning();

	logActivity(c, {
		action: "UPDATE",
		entity: "ORDER",
		entityId: orderId,
		details: {
			itemId,
			kitchenStatus: parsed.data.kitchenStatus,
		},
	});
	return ok(c, updated, "Kitchen status updated");
});
