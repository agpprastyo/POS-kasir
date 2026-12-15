import {
	type CashTransaction,
	cashTransactionCreate,
	type Shift,
	shiftEnd,
	shiftStart,
} from "@pos-kasir/shared";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth } from "../middleware/auth";
import type { AppEnv } from "../types";

export const shiftRoutes = new Hono<AppEnv>();

shiftRoutes.use("*", requireAuth);

const CASH_METHOD_ID = 1;

shiftRoutes.get("/current", async (c) => {
	const user = c.get("user");
	const db = createDb(c.env.DB);
	const [shift]: Shift[] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")),
		)
		.limit(1);
	return ok(c, shift ?? null);
});

shiftRoutes.post("/start", async (c) => {
	const user = c.get("user");
	const parsed = shiftStart.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const body = parsed.data;
	const db = createDb(c.env.DB);

	const [existing] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")),
		)
		.limit(1);
	if (existing) return fail(c, "You already have an open shift", 400);

	const [shift]: Shift[] = await db
		.insert(schema.shifts)
		.values({
			id: crypto.randomUUID(),
			userId: user.id,
			startingCash: body.startingCash,
			status: "open",
		})
		.returning();
	if (shift) {
		logActivity(c, {
			action: "CREATE",
			entity: "SHIFT",
			entityId: shift.id,
			details: { startingCash: shift.startingCash },
		});
	}
	return created(c, shift, "Shift started");
});

shiftRoutes.post("/end", async (c) => {
	const user = c.get("user");
	const parsed = shiftEnd.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const body = parsed.data;
	const db = createDb(c.env.DB);

	const [shift] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")),
		)
		.limit(1);
	if (!shift) return fail(c, "No open shift found", 404);

	// ponytail: cash sale = paid order with payment method 1 (seeded "Tunai", the manual-pay
	// default); there is no is_cash flag. Add one if payment methods become configurable.
	// Cash in/out come from cash_transactions; all in the shift's own rows.
	const [cashSales] = await db
		.select({ total: sql<number>`coalesce(sum(${schema.orders.netTotal}), 0)` })
		.from(schema.orders)
		.where(
			and(
				eq(schema.orders.shiftId, shift.id),
				eq(schema.orders.status, "paid"),
				eq(schema.orders.paymentMethodId, CASH_METHOD_ID),
			),
		);
	const [cashMoves] = await db
		.select({
			net: sql<number>`coalesce(sum(case ${schema.cashTransactions.type} when 'in' then ${schema.cashTransactions.amount} else -${schema.cashTransactions.amount} end), 0)`,
		})
		.from(schema.cashTransactions)
		.where(eq(schema.cashTransactions.shiftId, shift.id));
	const expectedCash =
		shift.startingCash +
		Number(cashSales?.total ?? 0) +
		Number(cashMoves?.net ?? 0);

	const [closed]: Shift[] = await db
		.update(schema.shifts)
		.set({
			expectedCash,
			status: "closed",
			endTime: new Date().toISOString(),
			endingCash: body.endingCash ?? shift.startingCash,
			notes: body.notes,
			updatedAt: new Date().toISOString(),
		})
		.where(eq(schema.shifts.id, shift.id))
		.returning();

	if (closed) {
		logActivity(c, {
			action: "UPDATE",
			entity: "SHIFT",
			entityId: closed.id,
			details: {
				status: "closed",
				expectedCash,
				endingCash: closed.endingCash,
			},
		});
	}
	return ok(c, closed, "Shift closed");
});

shiftRoutes.post("/cash-transaction", async (c) => {
	const user = c.get("user");
	const parsed = cashTransactionCreate.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(
			c,
			"shiftId, positive integer amount, type (in/out), and category are required",
			400,
		);
	}
	const body = parsed.data;

	const db = createDb(c.env.DB);
	const [shift] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(
				eq(schema.shifts.id, body.shiftId),
				eq(schema.shifts.userId, user.id),
				eq(schema.shifts.status, "open"),
			),
		)
		.limit(1);

	if (!shift) {
		return fail(c, "Open shift not found for current user", 404);
	}
	const [tx]: CashTransaction[] = await db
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

	if (tx) {
		logActivity(c, {
			action: "CREATE",
			entity: "SHIFT",
			entityId: shift.id,
			details: {
				shiftId: shift.id,
				type: tx.type,
				amount: tx.amount,
				category: tx.category,
			},
		});
	}
	return created(c, tx, "Cash transaction recorded");
});
