import { count, eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const categoryRoutes = new Hono<AppEnv>();

categoryRoutes.use("*", requireAuth);

categoryRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db.select().from(schema.categories);
	return ok(c, rows);
});

categoryRoutes.get("/count", async (c) => {
	const db = createDb(c.env.DB);
	const [result] = await db.select({ total: count() }).from(schema.categories);
	return ok(c, { count: result?.total ?? 0 });
});

const categorySchema = z.object({
	name: z.string().min(1),
	// ponytail: omitted stays undefined (PUT keeps old value); "" or null clears to NULL.
	description: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((v) => (v === undefined ? undefined : v || null)),
});

categoryRoutes.post("/", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = categorySchema.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createDb(c.env.DB);
	const [inserted] = await db
		.insert(schema.categories)
		.values({
			name: parsed.data.name,
			description: parsed.data.description ?? null,
		})
		.returning();
	if (inserted) {
		logActivity(c, {
			action: "CREATE",
			entity: "CATEGORY",
			entityId: inserted.id,
			details: { name: inserted.name },
		});
	}
	return created(c, inserted);
});

categoryRoutes.get("/:id", requireRole("manager"), async (c) => {
	const id = Number(c.req.param("id"));
	const db = createDb(c.env.DB);
	const [cat] = await db
		.select()
		.from(schema.categories)
		.where(eq(schema.categories.id, id))
		.limit(1);
	if (!cat) return fail(c, "Category not found", 404);
	return ok(c, cat);
});

categoryRoutes.put("/:id", requireRole("manager"), async (c) => {
	const id = Number(c.req.param("id"));
	const body = await c.req.json().catch(() => null);
	const parsed = categorySchema.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createDb(c.env.DB);
	const [updated] = await db
		.update(schema.categories)
		.set({
			name: parsed.data.name,
			description: parsed.data.description,
			updatedAt: new Date().toISOString(),
		})
		.where(eq(schema.categories.id, id))
		.returning();

	if (!updated) return fail(c, "Category not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "CATEGORY",
		entityId: id,
		details: { name: updated.name },
	});
	return ok(c, updated);
});

categoryRoutes.delete("/:id", requireRole("manager"), async (c) => {
	const id = Number(c.req.param("id"));
	const db = createDb(c.env.DB);
	const [deleted] = await db
		.delete(schema.categories)
		.where(eq(schema.categories.id, id))
		.returning({ id: schema.categories.id });
	if (!deleted) return fail(c, "Category not found", 404);
	logActivity(c, { action: "DELETE", entity: "CATEGORY", entityId: id });
	return ok(c, null, "Category deleted");
});
