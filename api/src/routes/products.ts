import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { uploadAsset, validateImageUpload } from "../lib/storage";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const productRoutes = new Hono<AppEnv>();

productRoutes.use("*", requireAuth);

// Zod 4 `.partial()` tetap menerapkan `.default()`, jadi PATCH harus dari skema tanpa default.
const productFields = z.object({
	name: z.string().min(1),
	categoryId: z.number().int().optional(),
	price: z.number().int().nonnegative(),
	costPrice: z.number().nonnegative(),
	stock: z.number().int().nonnegative(),
});
const createProductSchema = productFields.extend({
	costPrice: productFields.shape.costPrice.default(0),
	stock: productFields.shape.stock.default(0),
});
const patchProductSchema = productFields.partial();

productRoutes.get("/", async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.products)
		.where(isNull(schema.products.deletedAt));
	return ok(c, rows);
});

productRoutes.get("/trash", requireRole("admin"), async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.products)
		.where(isNotNull(schema.products.deletedAt));
	return ok(c, rows);
});

productRoutes.post("/", requireRole("manager"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = createProductSchema.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const id = crypto.randomUUID();
	const [inserted] = await db
		.insert(schema.products)
		.values({
			id,
			name: parsed.data.name,
			categoryId: parsed.data.categoryId,
			price: parsed.data.price,
			costPrice: parsed.data.costPrice,
			stock: parsed.data.stock,
		})
		.returning();

	logActivity(c, {
		action: "CREATE",
		entity: "PRODUCT",
		entityId: id,
		details: { name: parsed.data.name },
	});
	return created(c, inserted);
});

productRoutes.get("/:id", async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [product] = await db
		.select()
		.from(schema.products)
		.where(and(eq(schema.products.id, id), isNull(schema.products.deletedAt)))
		.limit(1);

	if (!product) return fail(c, "Product not found", 404);

	const options = await db
		.select()
		.from(schema.productOptions)
		.where(
			and(
				eq(schema.productOptions.productId, id),
				isNull(schema.productOptions.deletedAt),
			),
		);

	return ok(c, { ...product, options });
});

productRoutes.patch("/:id", requireRole("manager"), async (c) => {
	const id = c.req.param("id");
	const body = await c.req.json().catch(() => null);
	const parsed = patchProductSchema.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const update = db
		.update(schema.products)
		.set({ ...parsed.data, updatedAt: new Date().toISOString() })
		.where(eq(schema.products.id, id))
		.returning();
	const newStock = parsed.data.stock;
	let updated: typeof schema.products.$inferSelect | undefined;
	if (newStock === undefined) {
		[updated] = await update;
	} else {
		// History row first: reads pre-update stock, inserts nothing if unchanged or product missing.
		const history = db
			.insert(schema.stockHistory)
			.select(
				sql`SELECT ${crypto.randomUUID()}, id, ${c.get("user").id}, ${newStock} - stock, stock, ${newStock}, 'Manual adjustment', ${new Date().toISOString()} FROM products WHERE id = ${id} AND stock != ${newStock}`,
			);
		[, [updated]] = await db.batch([history, update]);
	}

	if (!updated) return fail(c, "Product not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "PRODUCT",
		entityId: id,
		details: { name: updated.name, fields: Object.keys(parsed.data) },
	});
	return ok(c, updated);
});

productRoutes.delete("/:id", requireRole("admin"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [deleted] = await db
		.update(schema.products)
		.set({ deletedAt: new Date().toISOString() })
		.where(and(eq(schema.products.id, id), isNull(schema.products.deletedAt)))
		.returning({ id: schema.products.id });
	if (!deleted) return fail(c, "Product not found", 404);
	logActivity(c, { action: "DELETE", entity: "PRODUCT", entityId: id });
	return ok(c, null, "Product moved to trash");
});

productRoutes.post("/trash/:id/restore", requireRole("admin"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [restored] = await db
		.update(schema.products)
		.set({ deletedAt: null, updatedAt: new Date().toISOString() })
		.where(eq(schema.products.id, id))
		.returning();
	if (!restored) return fail(c, "Product not found", 404);
	logActivity(c, {
		action: "UPDATE",
		entity: "PRODUCT",
		entityId: id,
		details: { name: restored.name, restored: true },
	});
	return ok(c, restored, "Product restored");
});

productRoutes.post("/:id/image", requireRole("manager"), async (c) => {
	const id = c.req.param("id");
	const formData = await c.req.formData().catch(() => null);
	const file = formData?.get("image");
	if (!(file instanceof File)) return fail(c, "image file is required", 400);
	const validationError = validateImageUpload(file);
	if (validationError) return fail(c, validationError, 400);

	const key = `products/${id}-${crypto.randomUUID()}`;
	const imageUrl = await uploadAsset(
		c.env.R2,
		key,
		await file.arrayBuffer(),
		file.type,
	);

	const db = createDb(c.env.DB);
	const [updated] = await db
		.update(schema.products)
		.set({ imageUrl, updatedAt: new Date().toISOString() })
		.where(eq(schema.products.id, id))
		.returning({ id: schema.products.id });
	if (updated) {
		logActivity(c, {
			action: "UPDATE",
			entity: "PRODUCT",
			entityId: id,
			details: { fields: ["imageUrl"] },
		});
	}

	return ok(c, { imageUrl }, "Product image uploaded");
});

productRoutes.get("/:id/stock-history", requireRole("manager"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const rows = await db
		.select()
		.from(schema.stockHistory)
		.where(eq(schema.stockHistory.productId, id))
		.orderBy(desc(schema.stockHistory.createdAt));
	return ok(c, rows);
});

productRoutes.post(
	"/:product_id/options",
	requireRole("manager"),
	async (c) => {
		const productId = c.req.param("product_id");
		const body: { name?: string; additionalPrice?: number } = await c.req
			.json()
			.catch(() => ({}));
		if (!body.name) return fail(c, "Option name is required", 400);

		const db = createDb(c.env.DB);
		const [inserted] = await db
			.insert(schema.productOptions)
			.values({
				id: crypto.randomUUID(),
				productId,
				name: body.name,
				additionalPrice: body.additionalPrice ?? 0,
			})
			.returning();
		return created(c, inserted);
	},
);
