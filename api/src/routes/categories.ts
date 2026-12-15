import {
	type Category,
	type CategoryCount,
	categoryCreate,
} from "@pos-kasir/shared";
import { count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const categoryRoutes = new Hono<AppEnv>();

categoryRoutes.use("*", requireAuth);

categoryRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const rows: Category[] = await db.select().from(schema.categories);
	return ok(c, rows);
});

categoryRoutes.get("/count", async (c) => {
	const db = createDb(c.env.DB);
	const [result] = await db.select({ total: count() }).from(schema.categories);
	const data: CategoryCount = { count: result?.total ?? 0 };
	return ok(c, data);
});

categoryRoutes.post("/", requirePermission("category.write"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = categoryCreate.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createDb(c.env.DB);
	const [inserted]: Category[] = await db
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

categoryRoutes.get("/:id", requirePermission("category.write"), async (c) => {
	const id = Number(c.req.param("id"));
	const db = createDb(c.env.DB);
	const [cat]: Category[] = await db
		.select()
		.from(schema.categories)
		.where(eq(schema.categories.id, id))
		.limit(1);
	if (!cat) return fail(c, "Category not found", 404);
	return ok(c, cat);
});

categoryRoutes.put("/:id", requirePermission("category.write"), async (c) => {
	const id = Number(c.req.param("id"));
	const body = await c.req.json().catch(() => null);
	const parsed = categoryCreate.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createDb(c.env.DB);
	const [updated]: Category[] = await db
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

categoryRoutes.delete(
	"/:id",
	requirePermission("category.write"),
	async (c) => {
		const id = Number(c.req.param("id"));
		const db = createDb(c.env.DB);
		const [deleted] = await db
			.delete(schema.categories)
			.where(eq(schema.categories.id, id))
			.returning({ id: schema.categories.id });
		if (!deleted) return fail(c, "Category not found", 404);
		logActivity(c, { action: "DELETE", entity: "CATEGORY", entityId: id });
		return ok(c, null, "Category deleted");
	},
);
