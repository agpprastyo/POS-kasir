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
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const shiftRoutes = new Hono<AppEnv>();

shiftRoutes.use("*", requireAuth, requirePermission("pos.use"));

export const CASH_METHOD_ID = 1;

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
export const isOpenShiftConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /UNIQUE constraint failed: shifts\.workspace_id, shifts\.user_id/.test(
		src instanceof Error ? src.message : String(src),
	);
};

// ponytail: cash sale = paid order with payment method 1 (seeded "Tunai", the manual-pay
// default); there is no is_cash flag. Add one if payment methods become configurable.
// Orders join a shift when paid (see orders.ts), so this is final once the shift closes.
// Raw column names: the fragment runs inside UPDATE shifts (here and in cron.ts).
export const expectedCashSql = sql<number>`starting_cash
	+ coalesce((SELECT sum(net_total) FROM orders WHERE orders.shift_id = shifts.id AND orders.status = 'paid' AND orders.payment_method_id = ${CASH_METHOD_ID}), 0)
	+ coalesce((SELECT sum(CASE type WHEN 'in' THEN amount ELSE -amount END) FROM cash_transactions WHERE cash_transactions.shift_id = shifts.id), 0)`;

shiftRoutes.get("/current", async (c) => {
	const user = c.get("user");
	const db = createWorkspaceDb(c);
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
	const db = createWorkspaceDb(c);

	const [existing] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")),
		)
		.limit(1);
	if (existing) return fail(c, "You already have an open shift", 400);

	let shift: Shift | undefined;
	try {
		[shift] = await db
			.insert(schema.shifts)
			.values({
				id: crypto.randomUUID(),
				userId: user.id,
				startingCash: body.startingCash,
				status: "open",
			})
			.returning();
	} catch (e) {
		// Concurrent start passed the check above; the partial unique index decides (#493).
		if (isOpenShiftConflict(e))
			return fail(c, "You already have an open shift", 400);
		throw e;
	}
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
	const db = createWorkspaceDb(c);

	const [shift] = await db
		.select()
		.from(schema.shifts)
		.where(
			and(eq(schema.shifts.userId, user.id), eq(schema.shifts.status, "open")),
		)
		.limit(1);
	if (!shift) return fail(c, "No open shift found", 404);

	const [closed]: Shift[] = await db
		.update(schema.shifts)
		.set({
			expectedCash: expectedCashSql,
			status: "closed",
			endTime: new Date().toISOString(),
			endingCash: body.endingCash ?? shift.startingCash,
			notes: body.notes,
			updatedAt: new Date().toISOString(),
		})
		.where(
			and(eq(schema.shifts.id, shift.id), eq(schema.shifts.status, "open")),
		)
		.returning();
	// Lost a race with another /end: the closed shift's expected_cash must not be rewritten.
	if (!closed) return fail(c, "Shift already closed", 409);

	logActivity(c, {
		action: "UPDATE",
		entity: "SHIFT",
		entityId: closed.id,
		details: {
			status: "closed",
			expectedCash: closed.expectedCash,
			endingCash: closed.endingCash,
		},
	});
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

	const db = createWorkspaceDb(c);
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
