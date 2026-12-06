import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "../db";
import { created, fail, ok } from "../lib/response";
import { requireAuth } from "../middleware/auth";
import type { AppEnv } from "../types";

export const shiftRoutes = new Hono<AppEnv>();

shiftRoutes.use("*", requireAuth);

shiftRoutes.get("/current", async (c) => {
  const user = c.get("user");
  const db = createDb(c.env.DB);
  const [shift] = await db
    .select()
    .from(schema.shifts)
    .where(and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")))
    .limit(1);
  return ok(c, shift ?? null);
});

shiftRoutes.post("/start", async (c) => {
  const user = c.get("user");
  const body: { startingCash?: number } = await c.req.json().catch(() => ({}));
  const db = createDb(c.env.DB);

  const [existing] = await db
    .select()
    .from(schema.shifts)
    .where(and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")))
    .limit(1);
  if (existing) return fail(c, "You already have an open shift", 400);

  const [shift] = await db
    .insert(schema.shifts)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      startingCash: body.startingCash ?? 0,
      status: "open",
    })
    .returning();
  return created(c, shift, "Shift started");
});

shiftRoutes.post("/end", async (c) => {
  const user = c.get("user");
  const body: { endingCash?: number; notes?: string } = await c.req.json().catch(() => ({}));
  const db = createDb(c.env.DB);

  const [shift] = await db
    .select()
    .from(schema.shifts)
    .where(and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")))
    .limit(1);
  if (!shift) return fail(c, "No open shift found", 404);

  const [closed] = await db
    .update(schema.shifts)
    .set({
      status: "closed",
      endTime: new Date().toISOString(),
      endingCash: body.endingCash ?? shift.startingCash,
      notes: body.notes,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(schema.shifts.id, shift.id))
    .returning();

  return ok(c, closed, "Shift closed");
});

shiftRoutes.post("/cash-transaction", async (c) => {
  const user = c.get("user");
  const body: {
    shiftId?: string;
    amount?: number;
    type?: "in" | "out";
    category?: string;
    description?: string;
  } = await c.req.json().catch(() => ({}));

  if (
    !body.shiftId ||
    typeof body.amount !== "number" ||
    !Number.isInteger(body.amount) ||
    body.amount <= 0 ||
    (body.type !== "in" && body.type !== "out") ||
    !body.category
  ) {
    return fail(c, "shiftId, positive integer amount, type (in/out), and category are required", 400);
  }

  const db = createDb(c.env.DB);
  const [shift] = await db
    .select()
    .from(schema.shifts)
    .where(and(eq(schema.shifts.id, body.shiftId), eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")))
    .limit(1);

  if (!shift) {
    return fail(c, "Open shift not found for current user", 404);
  }
  const [tx] = await db
    .insert(schema.cashTransactions)
    .values({
      id: crypto.randomUUID(),
      shiftId: body.shiftId,
      userId: user.id,
      amount: body.amount,
      type: body.type,
      category: body.category,
      description: body.description,
    })
    .returning();

  return created(c, tx, "Cash transaction recorded");
});
