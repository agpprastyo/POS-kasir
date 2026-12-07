import { eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const customerRoutes = new Hono<AppEnv>();

customerRoutes.use("*", requireAuth);

customerRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db.select().from(schema.customers);
	return ok(c, rows);
});

const customerSchema = z.object({
	name: z.string().min(1),
	phone: z.string().optional(),
	email: z.email().optional(),
	address: z.string().optional(),
});

customerRoutes.post("/", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = customerSchema.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const [inserted] = await db
		.insert(schema.customers)
		.values({ id: crypto.randomUUID(), ...parsed.data })
		.returning();
	if (inserted) {
		logActivity(c, {
			action: "CREATE",
			entity: "CUSTOMER",
			entityId: inserted.id,
			details: { name: inserted.name },
		});
	}
	return created(c, inserted);
});

customerRoutes.get("/:id", async (c) => {
	const db = createDb(c.env.DB);
	const [customer] = await db
		.select()
		.from(schema.customers)
		.where(eq(schema.customers.id, c.req.param("id")))
		.limit(1);
	if (!customer) return fail(c, "Customer not found", 404);
	return ok(c, customer);
});

customerRoutes.put("/:id", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = customerSchema.partial().safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const [updated] = await db
		.update(schema.customers)
		.set({ ...parsed.data, updatedAt: new Date().toISOString() })
		.where(eq(schema.customers.id, c.req.param("id")))
		.returning();
	if (!updated) return fail(c, "Customer not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "CUSTOMER",
		entityId: updated.id,
		details: { name: updated.name, fields: Object.keys(parsed.data) },
	});
	return ok(c, updated);
});
