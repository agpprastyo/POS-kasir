import {
	type Category,
	type CategoryCount,
	categoryCreate,
} from "@pos-kasir/shared";
import { count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

const causeMessage = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return src instanceof Error ? src.message : String(src);
};

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const isNameConflict = (e: unknown) =>
	/UNIQUE constraint failed: categories\.workspace_id, categories\.name/.test(
		causeMessage(e),
	);
const isFkConflict = (e: unknown) =>
	/FOREIGN KEY constraint failed/.test(causeMessage(e));

export const categoryRoutes = new Hono<AppEnv>();

categoryRoutes.use("*", requireAuth);

categoryRoutes.get(
	"/",
	requirePermission("data.read", "category.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const rows: Category[] = await db
			.select()
			.from(schema.categories)
			.orderBy(schema.categories.id);
		return ok(c, rows);
	},
);

categoryRoutes.get(
	"/count",
	requirePermission("data.read", "category.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const [result] = await db
			.select({ total: count() })
			.from(schema.categories);
		const data: CategoryCount = { count: result?.total ?? 0 };
		return ok(c, data);
	},
);

categoryRoutes.post("/", requirePermission("category.create"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = categoryCreate.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createWorkspaceDb(c);
	let inserted: Category | undefined;
	try {
		[inserted] = await db
			.insert(schema.categories)
			.values({
				name: parsed.data.name,
				description: parsed.data.description ?? null,
			})
			.returning();
	} catch (e) {
		if (isNameConflict(e)) return fail(c, "Category already exists", 409);
		throw e;
	}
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

categoryRoutes.get("/:id", requirePermission("category.update"), async (c) => {
	const id = Number(c.req.param("id"));
	const db = createWorkspaceDb(c);
	const [cat]: Category[] = await db
		.select()
		.from(schema.categories)
		.where(eq(schema.categories.id, id))
		.limit(1);
	if (!cat) return fail(c, "Category not found", 404);
	return ok(c, cat);
});

categoryRoutes.put("/:id", requirePermission("category.update"), async (c) => {
	const id = Number(c.req.param("id"));
	const body = await c.req.json().catch(() => null);
	const parsed = categoryCreate.safeParse(body);
	if (!parsed.success) return fail(c, "Invalid category", 400);

	const db = createWorkspaceDb(c);
	let updated: Category | undefined;
	try {
		[updated] = await db
			.update(schema.categories)
			.set({
				name: parsed.data.name,
				description: parsed.data.description,
				updatedAt: new Date().toISOString(),
			})
			.where(eq(schema.categories.id, id))
			.returning();
	} catch (e) {
		if (isNameConflict(e)) return fail(c, "Category already exists", 409);
		throw e;
	}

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
	requirePermission("category.delete"),
	async (c) => {
		const id = Number(c.req.param("id"));
		const db = createWorkspaceDb(c);
		let deleted: { id: number } | undefined;
		try {
			[deleted] = await db
				.delete(schema.categories)
				.where(eq(schema.categories.id, id))
				.returning({ id: schema.categories.id });
		} catch (e) {
			if (isFkConflict(e)) return fail(c, "Category is in use", 409);
			throw e;
		}
		if (!deleted) return fail(c, "Category not found", 404);
		logActivity(c, { action: "DELETE", entity: "CATEGORY", entityId: id });
		return ok(c, null, "Category deleted");
	},
);
