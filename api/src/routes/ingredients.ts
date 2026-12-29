import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const ingredientRoutes = new Hono<AppEnv>();

ingredientRoutes.use("*", requireAuth);

const createIngredientBody = z.object({
	name: z.string().trim().min(1).max(80),
	unit: z.string().trim().min(1).max(24),
	stock: z.number().min(0).default(0),
	costPerUnit: z.number().int().min(0).default(0),
	minStock: z.number().min(0).default(0),
});

ingredientRoutes.get("/", requirePermission("product.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db
		.select()
		.from(schema.ingredients)
		.orderBy(desc(schema.ingredients.createdAt));
	return ok(c, rows);
});

ingredientRoutes.post("/", requirePermission("product.create"), async (c) => {
	const parsed = createIngredientBody.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Invalid ingredient payload", 400);
	}
	const data = parsed.data;
	const db = createWorkspaceDb(c);
	const [dup] = await db
		.select({ id: schema.ingredients.id })
		.from(schema.ingredients)
		.where(eq(schema.ingredients.name, data.name))
		.limit(1);
	if (dup) {
		return fail(c, "Ingredient name already exists", 409);
	}

	const id = crypto.randomUUID();
	await db.insert(schema.ingredients).values({
		id,
		name: data.name,
		unit: data.unit,
		stock: data.stock,
		costPerUnit: data.costPerUnit,
		minStock: data.minStock,
	});

	logActivity(c, {
		action: "CREATE",
		entity: "PRODUCT",
		entityId: id,
		details: { event: "INGREDIENT_CREATED", name: data.name, unit: data.unit },
	});

	return created(c, { id, ...data }, "Ingredient created");
});

ingredientRoutes.delete(
	"/:id",
	requirePermission("product.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		const [deleted] = await db
			.delete(schema.ingredients)
			.where(eq(schema.ingredients.id, id))
			.returning({ id: schema.ingredients.id });
		if (!deleted) {
			return fail(c, "Ingredient not found", 404);
		}
		logActivity(c, {
			action: "DELETE",
			entity: "PRODUCT",
			entityId: id,
			details: { event: "INGREDIENT_DELETED" },
		});
		return ok(c, null, "Ingredient deleted");
	},
);
