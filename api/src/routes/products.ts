import {
	type Product,
	type ProductDetail,
	type ProductImage,
	type ProductsPage,
	productCreate,
	productOptionCreate,
	productsQuery,
	productUpdate,
	type StockHistory,
} from "@pos-kasir/shared";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { deleteAsset, uploadAsset, validateImageUpload } from "../lib/storage";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const productRoutes = new Hono<AppEnv>();

async function categoryExists(db: ReturnType<typeof createDb>, id: number) {
	const [row] = await db
		.select({ id: schema.categories.id })
		.from(schema.categories)
		.where(eq(schema.categories.id, id))
		.limit(1);
	return !!row;
}

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const causeMessage = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return src instanceof Error ? src.message : String(src);
};
const codeConflict = (e: unknown) => {
	const m = /UNIQUE constraint failed: products\.(barcode|sku)/.exec(
		causeMessage(e),
	);
	return m
		? m[1] === "sku"
			? "SKU already exists"
			: "Barcode already exists"
		: null;
};

productRoutes.use("*", requireAuth);

productRoutes.get("/", async (c) => {
	const parsed = productsQuery.safeParse(c.req.query());
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { barcode } = parsed.data;
	const db = createDb(c.env.DB);
	const where = and(
		isNull(schema.products.deletedAt),
		barcode ? eq(schema.products.barcode, barcode) : undefined,
	);
	// Neither page nor limit: legacy answer (every active product, bare array).
	if (parsed.data.page === undefined && parsed.data.limit === undefined) {
		const rows: Product[] = await db
			.select()
			.from(schema.products)
			.where(where);
		return ok(c, rows);
	}
	const page = parsed.data.page ?? 1;
	const limit = parsed.data.limit ?? 20;
	const [rows, [count]] = await Promise.all([
		db
			.select()
			.from(schema.products)
			.where(where)
			.orderBy(asc(schema.products.name), asc(schema.products.id))
			.limit(limit)
			.offset((page - 1) * limit),
		db
			.select({ total: sql<number>`count(*)` })
			.from(schema.products)
			.where(where),
	]);
	// Same envelope as `ok`, plus paging meta next to `data`.
	const body: ProductsPage = {
		success: true,
		message: "Success",
		data: rows,
		total: Number(count?.total ?? 0),
		page,
		limit,
	};
	return c.json(body);
});

productRoutes.get("/trash", requirePermission("product.delete"), async (c) => {
	const db = createDb(c.env.DB);
	const rows: Product[] = await db
		.select()
		.from(schema.products)
		.where(isNotNull(schema.products.deletedAt));
	return ok(c, rows);
});

productRoutes.post("/", requirePermission("product.write"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = productCreate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const { categoryId } = parsed.data;
	if (categoryId !== undefined && !(await categoryExists(db, categoryId)))
		return fail(c, "Category not found", 400);
	const id = crypto.randomUUID();
	let inserted: Product | undefined;
	try {
		[inserted] = await db
			.insert(schema.products)
			.values({
				id,
				name: parsed.data.name,
				categoryId: parsed.data.categoryId,
				price: parsed.data.price,
				costPrice: parsed.data.costPrice,
				stock: parsed.data.stock,
				barcode: parsed.data.barcode,
				sku: parsed.data.sku,
			})
			.returning();
	} catch (e) {
		const conflict = codeConflict(e);
		if (conflict) return fail(c, conflict, 409);
		throw e;
	}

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

	const detail: ProductDetail = { ...product, options };
	return ok(c, detail);
});

productRoutes.patch("/:id", requirePermission("product.write"), async (c) => {
	const id = c.req.param("id");
	const body = await c.req.json().catch(() => null);
	const parsed = productUpdate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createDb(c.env.DB);
	const { categoryId } = parsed.data;
	if (categoryId !== undefined && !(await categoryExists(db, categoryId)))
		return fail(c, "Category not found", 400);
	const update = db
		.update(schema.products)
		.set({ ...parsed.data, updatedAt: new Date().toISOString() })
		.where(and(eq(schema.products.id, id), isNull(schema.products.deletedAt)))
		.returning();
	const newStock = parsed.data.stock;
	let updated: Product | undefined;
	try {
		if (newStock === undefined) {
			[updated] = await update;
		} else {
			// History row first: reads pre-update stock, inserts nothing if unchanged or product missing.
			const history = db
				.insert(schema.stockHistory)
				.select(
					sql`SELECT ${crypto.randomUUID()}, id, ${c.get("user").id}, ${newStock} - stock, stock, ${newStock}, 'Manual adjustment', datetime('now') FROM products WHERE id = ${id} AND deleted_at IS NULL AND stock != ${newStock}`,
				);
			[, [updated]] = await db.batch([history, update]);
		}
	} catch (e) {
		const conflict = codeConflict(e);
		if (conflict) return fail(c, conflict, 409);
		throw e;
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

productRoutes.delete("/:id", requirePermission("product.delete"), async (c) => {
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

productRoutes.post(
	"/trash/:id/restore",
	requirePermission("product.delete"),
	async (c) => {
		const id = c.req.param("id");
		const db = createDb(c.env.DB);
		const [restored]: Product[] = await db
			.update(schema.products)
			.set({ deletedAt: null, updatedAt: new Date().toISOString() })
			.where(
				and(eq(schema.products.id, id), isNotNull(schema.products.deletedAt)),
			)
			.returning();
		if (!restored) return fail(c, "Product not found", 404);
		logActivity(c, {
			action: "UPDATE",
			entity: "PRODUCT",
			entityId: id,
			details: { name: restored.name, restored: true },
		});
		return ok(c, restored, "Product restored");
	},
);

productRoutes.post(
	"/:id/image",
	requirePermission("product.write"),
	async (c) => {
		const id = c.req.param("id");
		const formData = await c.req.formData().catch(() => null);
		const file = formData?.get("image");
		if (!(file instanceof File)) return fail(c, "image file is required", 400);
		const validationError = validateImageUpload(file);
		if (validationError) return fail(c, validationError, 400);

		const db = createDb(c.env.DB);
		const [exists] = await db
			.select({ id: schema.products.id })
			.from(schema.products)
			.where(
				and(eq(schema.products.id, id), isNull(schema.products.deletedAt)),
			);
		if (!exists) return fail(c, "Product not found", 404);

		const key = `products/${id}-${crypto.randomUUID()}`;
		const imageUrl = await uploadAsset(
			c.env.R2,
			key,
			await file.arrayBuffer(),
			file.type,
		);

		const [updated] = await db
			.update(schema.products)
			.set({ imageUrl, updatedAt: new Date().toISOString() })
			.where(and(eq(schema.products.id, id), isNull(schema.products.deletedAt)))
			.returning({ id: schema.products.id })
			.catch(async (err) => {
				await deleteAsset(c.env.R2, key);
				throw err;
			});
		if (!updated) {
			await deleteAsset(c.env.R2, key);
			return fail(c, "Product not found", 404);
		}
		logActivity(c, {
			action: "UPDATE",
			entity: "PRODUCT",
			entityId: id,
			details: { fields: ["imageUrl"] },
		});

		const data: ProductImage = { imageUrl };
		return ok(c, data, "Product image uploaded");
	},
);

productRoutes.get(
	"/:id/stock-history",
	requirePermission("product.write"),
	async (c) => {
		const id = c.req.param("id");
		const db = createDb(c.env.DB);
		const rows: StockHistory[] = await db
			.select()
			.from(schema.stockHistory)
			.where(eq(schema.stockHistory.productId, id))
			.orderBy(desc(schema.stockHistory.createdAt));
		return ok(c, rows);
	},
);

productRoutes.post(
	"/:product_id/options",
	requirePermission("product.write"),
	async (c) => {
		const productId = c.req.param("product_id");
		const parsed = productOptionCreate.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const body = parsed.data;

		const db = createDb(c.env.DB);
		const [product] = await db
			.select({ id: schema.products.id })
			.from(schema.products)
			.where(
				and(
					eq(schema.products.id, productId),
					isNull(schema.products.deletedAt),
				),
			);
		if (!product) return fail(c, "Product not found", 404);

		const optionId = crypto.randomUUID();
		const [inserted] = await db
			.insert(schema.productOptions)
			.values({
				id: optionId,
				productId,
				name: body.name,
				additionalPrice: body.additionalPrice ?? 0,
			})
			.returning();
		logActivity(c, {
			action: "CREATE",
			entity: "PRODUCT",
			entityId: productId,
			details: { optionId, name: body.name },
		});
		return created(c, inserted);
	},
);
