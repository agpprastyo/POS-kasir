import { and, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const receivableRoutes = new Hono<AppEnv>();

receivableRoutes.use("*", requireAuth);

const createBody = z.object({
	customerId: z.string().trim().min(1),
	orderId: z.string().trim().min(1).optional(),
	totalAmount: z.number().int().positive(),
	dueDate: z.string().trim().min(1).max(32).optional(),
	note: z.string().trim().max(255).optional(),
});

const paymentBody = z.object({
	amount: z.number().int().positive(),
	paymentMethod: z.string().trim().min(1).max(40).default("cash"),
	shiftId: z.string().trim().min(1).optional(),
	note: z.string().trim().max(255).optional(),
});

const DAY_MS = 86_400_000;

receivableRoutes.get(
	"/aging",
	requirePermission("customer.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const rows = await db
			.select({
				totalAmount: schema.receivables.totalAmount,
				paidAmount: schema.receivables.paidAmount,
				dueDate: schema.receivables.dueDate,
				createdAt: schema.receivables.createdAt,
			})
			.from(schema.receivables)
			.where(ne(schema.receivables.status, "paid"));

		const nowMs = Date.now();
		const buckets = {
			current: 0,
			days_1_30: 0,
			days_31_60: 0,
			days_61_90: 0,
			days_over_90: 0,
			totalRemaining: 0,
		};

		for (const r of rows) {
			const remaining = Math.max(0, r.totalAmount - r.paidAmount);
			if (remaining <= 0) continue;
			const refDate = r.dueDate ?? r.createdAt;
			const refMs = Date.parse(refDate);
			const daysOverdue = Number.isNaN(refMs)
				? 0
				: Math.floor((nowMs - refMs) / DAY_MS);

			if (daysOverdue <= 0) {
				buckets.current += remaining;
			} else if (daysOverdue <= 30) {
				buckets.days_1_30 += remaining;
			} else if (daysOverdue <= 60) {
				buckets.days_31_60 += remaining;
			} else if (daysOverdue <= 90) {
				buckets.days_61_90 += remaining;
			} else {
				buckets.days_over_90 += remaining;
			}
			buckets.totalRemaining += remaining;
		}

		return ok(c, buckets);
	},
);

receivableRoutes.post("/", requirePermission("pos.use"), async (c) => {
	const parsed = createBody.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) {
		return fail(c, "Invalid receivable payload", 400);
	}
	const { customerId, orderId, totalAmount, dueDate, note } = parsed.data;
	const db = createWorkspaceDb(c);
	const [customer] = await db
		.select({ id: schema.customers.id })
		.from(schema.customers)
		.where(eq(schema.customers.id, customerId))
		.limit(1);
	if (!customer) return fail(c, "Customer not found", 404);

	const id = crypto.randomUUID();
	await db.insert(schema.receivables).values({
		id,
		customerId,
		orderId: orderId ?? null,
		totalAmount,
		paidAmount: 0,
		status: "unpaid",
		dueDate: dueDate ?? null,
		note: note ?? null,
	});

	logActivity(c, {
		action: "CREATE",
		entity: "CUSTOMER",
		entityId: id,
		details: { customerId, totalAmount, dueDate: dueDate ?? null },
	});

	return created(
		c,
		{
			id,
			customerId,
			orderId: orderId ?? null,
			totalAmount,
			paidAmount: 0,
			remainingAmount: totalAmount,
			status: "unpaid",
			dueDate: dueDate ?? null,
			note: note ?? null,
		},
		"Receivable created",
	);
});

receivableRoutes.get("/", requirePermission("customer.read"), async (c) => {
	const statusParam = c.req.query("status");
	const customerId = c.req.query("customerId");
	const db = createWorkspaceDb(c);

	const conditions = [];
	if (
		statusParam === "unpaid" ||
		statusParam === "partial" ||
		statusParam === "paid"
	) {
		conditions.push(eq(schema.receivables.status, statusParam));
	}
	if (customerId) {
		conditions.push(eq(schema.receivables.customerId, customerId));
	}

	const baseQuery = db
		.select({
			id: schema.receivables.id,
			customerId: schema.receivables.customerId,
			customerName: schema.customers.name,
			orderId: schema.receivables.orderId,
			totalAmount: schema.receivables.totalAmount,
			paidAmount: schema.receivables.paidAmount,
			status: schema.receivables.status,
			dueDate: schema.receivables.dueDate,
			note: schema.receivables.note,
			createdAt: schema.receivables.createdAt,
			updatedAt: schema.receivables.updatedAt,
		})
		.from(schema.receivables)
		.innerJoin(
			schema.customers,
			eq(schema.receivables.customerId, schema.customers.id),
		);

	const rows =
		conditions.length > 0
			? await baseQuery
					.where(and(...conditions))
					.orderBy(desc(schema.receivables.createdAt))
			: await baseQuery.orderBy(desc(schema.receivables.createdAt));

	return ok(
		c,
		rows.map((r) => ({
			...r,
			remainingAmount: Math.max(0, r.totalAmount - r.paidAmount),
		})),
	);
});

receivableRoutes.post(
	"/:id/payments",
	requirePermission("pos.use"),
	async (c) => {
		const id = c.req.param("id");
		const parsed = paymentBody.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success) {
			return fail(c, "Invalid payment payload", 400);
		}
		const { amount, paymentMethod, shiftId, note } = parsed.data;
		const db = createWorkspaceDb(c);
		const [existing] = await db
			.select()
			.from(schema.receivables)
			.where(eq(schema.receivables.id, id))
			.limit(1);
		if (!existing) return fail(c, "Receivable not found", 404);

		const remaining = existing.totalAmount - existing.paidAmount;
		if (remaining <= 0) {
			return fail(c, "Receivable is already paid", 400);
		}
		if (amount > remaining) {
			return fail(c, "Payment amount exceeds remaining balance", 400);
		}

		const newPaidAmount = existing.paidAmount + amount;
		const newStatus =
			newPaidAmount >= existing.totalAmount ? "paid" : "partial";
		const paymentId = crypto.randomUUID();
		const userId = c.get("user").id;

		await db.batch([
			db.insert(schema.receivablePayments).values({
				id: paymentId,
				receivableId: id,
				amount,
				paymentMethod,
				shiftId: shiftId ?? null,
				userId,
				note: note ?? null,
			}),
			db
				.update(schema.receivables)
				.set({
					paidAmount: newPaidAmount,
					status: newStatus,
					updatedAt: new Date().toISOString(),
				})
				.where(eq(schema.receivables.id, id)),
		]);

		logActivity(c, {
			action: "CREATE",
			entity: "CUSTOMER",
			entityId: paymentId,
			details: { receivableId: id, amount, status: newStatus },
		});

		return created(
			c,
			{
				id: paymentId,
				receivableId: id,
				amount,
				paidAmount: newPaidAmount,
				remainingAmount: Math.max(0, existing.totalAmount - newPaidAmount),
				status: newStatus,
			},
			"Receivable payment recorded",
		);
	},
);
