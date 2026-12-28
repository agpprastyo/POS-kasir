import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const expenseRoutes = new Hono<AppEnv>();
expenseRoutes.use("*", requireAuth);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const createExpenseBody = z.object({
	date: dateStr,
	category: z.string().trim().min(1).max(80),
	amount: z.number().int().positive(),
	note: z.string().trim().max(500).optional(),
	shiftId: z.string().trim().min(1).optional(),
});

expenseRoutes.get("/", requirePermission("report.view"), async (c) => {
	const start = c.req.query("start");
	const end = c.req.query("end");
	const db = createWorkspaceDb(c);
	const filters = [];
	if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) {
		filters.push(gte(schema.expenses.date, start));
	}
	if (end && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
		filters.push(lte(schema.expenses.date, end));
	}
	const rows = await db
		.select({
			id: schema.expenses.id,
			date: schema.expenses.date,
			category: schema.expenses.category,
			amount: schema.expenses.amount,
			note: schema.expenses.note,
			userId: schema.expenses.userId,
			shiftId: schema.expenses.shiftId,
			createdAt: schema.expenses.createdAt,
		})
		.from(schema.expenses)
		.where(filters.length > 0 ? and(...filters) : undefined)
		.orderBy(desc(schema.expenses.date), desc(schema.expenses.createdAt));

	const [{ total = 0 } = { total: 0 }] = await db
		.select({
			total: sql<number>`coalesce(sum(${schema.expenses.amount}), 0)`,
		})
		.from(schema.expenses)
		.where(filters.length > 0 ? and(...filters) : undefined);

	return ok(c, { expenses: rows, total });
});

expenseRoutes.post("/", requirePermission("settings.manage"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = createExpenseBody.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid expense payload", 400);
	const db = createWorkspaceDb(c);
	const user = c.get("user");
	const id = crypto.randomUUID();
	const [inserted] = await db
		.insert(schema.expenses)
		.values({
			id,
			date: parsed.data.date,
			category: parsed.data.category,
			amount: parsed.data.amount,
			note: parsed.data.note ?? null,
			userId: user.id,
			shiftId: parsed.data.shiftId ?? null,
		})
		.returning();
	return created(c, inserted);
});

expenseRoutes.delete(
	"/:id",
	requirePermission("settings.manage"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		const [deleted] = await db
			.delete(schema.expenses)
			.where(eq(schema.expenses.id, id))
			.returning({ id: schema.expenses.id });
		if (!deleted) return fail(c, "Expense not found", 404);
		return ok(c, null, "Expense deleted");
	},
);
