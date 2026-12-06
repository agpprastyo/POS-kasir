import { and, count, eq, isNull, lte, sum } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "../db";
import { ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const reportRoutes = new Hono<AppEnv>();

reportRoutes.use("*", requireAuth, requireRole("manager"));

reportRoutes.get("/dashboard-summary", async (c) => {
  const db = createDb(c.env.DB);
  const [sales] = await db
    .select({
      totalOrders: count(),
      totalRevenue: sum(schema.orders.netTotal),
    })
    .from(schema.orders)
    .where(eq(schema.orders.status, "paid"));

  const [lowStock] = await db
    .select({ total: count() })
    .from(schema.products)
    .where(and(isNull(schema.products.deletedAt), lte(schema.products.stock, 10)));

  return ok(c, {
    totalOrders: sales?.totalOrders ?? 0,
    totalRevenue: Number(sales?.totalRevenue ?? 0),
    lowStockCount: lowStock?.total ?? 0,
  });
});

reportRoutes.get("/low-stock", async (c) => {
  const rawThreshold = Number(c.req.query("threshold") ?? 10);
  const threshold = Number.isFinite(rawThreshold) && rawThreshold >= 0 ? Math.floor(rawThreshold) : 10;
  const db = createDb(c.env.DB);
  const rows = await db
    .select()
    .from(schema.products)
    .where(and(isNull(schema.products.deletedAt), lte(schema.products.stock, threshold)));
  return ok(c, rows);
});

reportRoutes.get("/sales", async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.status, "paid"));
  return ok(c, rows);
});
