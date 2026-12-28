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
} from "@lokakas/shared";
import { and, asc, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { logActivity } from "../lib/activity";
import { buildCsv } from "../lib/csv";
import { byRowid, createWorkspaceDb, type WorkspaceDb } from "../lib/db";
import { assertWithinLimit, limitOf } from "../lib/features";
import { created, fail, ok } from "../lib/response";
import { deleteAsset, uploadAsset, validateImageUpload } from "../lib/storage";
import { requireAuth, requirePermission } from "../middleware/auth";
import type { AppEnv } from "../types";

export const productRoutes = new Hono<AppEnv>();

async function categoryExists(db: WorkspaceDb, id: number) {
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
const codeConflict = async (
	db: WorkspaceDb,
	e: unknown,
	codes: { barcode?: string | null; sku?: string | null },
) => {
	const m =
		/UNIQUE constraint failed: products\.workspace_id, products\.(barcode|sku)/.exec(
			causeMessage(e),
		);
	if (!m) return null;
	const field = m[1] === "sku" ? "sku" : "barcode";
	const label = field === "sku" ? "SKU" : "Barcode";
	const value = codes[field];
	const [holder] = value
		? await db
				.select({ deletedAt: schema.products.deletedAt })
				.from(schema.products)
				.where(eq(schema.products[field], value))
				.limit(1)
		: [];
	return holder?.deletedAt
		? `${label} already exists (held by a trashed product; restore it to free the code)`
		: `${label} already exists`;
};

productRoutes.use("*", requireAuth);

productRoutes.get(
	"/",
	requirePermission("data.read", "product.read"),
	async (c) => {
		const parsed = productsQuery.safeParse(c.req.query());
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const { barcode, search, category_id: categoryId } = parsed.data;
		const db = createWorkspaceDb(c);
		// ponytail: LIKE '%x%' scans the table; fine for a small catalog, add FTS when it grows.
		const like = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : "";
		const where = and(
			isNull(schema.products.deletedAt),
			barcode ? eq(schema.products.barcode, barcode) : undefined,
			categoryId !== undefined
				? eq(schema.products.categoryId, categoryId)
				: undefined,
			search
				? or(
						...[
							schema.products.name,
							schema.products.barcode,
							schema.products.sku,
						].map((col) => sql`${col} like ${like} escape '\\'`),
					)
				: undefined,
		);
		// Neither page nor limit: legacy answer (every active product, bare array).
		if (parsed.data.page === undefined && parsed.data.limit === undefined) {
			const rows: Product[] = await db
				.select()
				.from(schema.products)
				.where(where)
				.orderBy(byRowid(schema.products));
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
	},
);

productRoutes.get("/trash", requirePermission("product.delete"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows: Product[] = await db
		.select()
		.from(schema.products)
		.where(isNotNull(schema.products.deletedAt))
		.orderBy(byRowid(schema.products));
	return ok(c, rows);
});

productRoutes.post("/", requirePermission("product.create"), async (c) => {
	const body = await c.req.json().catch(() => null);
	const parsed = productCreate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
	const { categoryId } = parsed.data;
	if (categoryId !== undefined && !(await categoryExists(db, categoryId)))
		return fail(c, "Category not found", 400);
	const id = crypto.randomUUID();
	const p = parsed.data;
	const max = await limitOf(c, "products");
	let inserted: Product | undefined;
	try {
		// Count and insert in one statement: concurrent creates cannot both pass the limit.
		const guard =
			max === undefined || max === Number.POSITIVE_INFINITY
				? sql`1`
				: sql`(SELECT COUNT(*) FROM products WHERE workspace_id = ${db.workspaceId} AND deleted_at IS NULL) < ${max}`;
		[inserted] = (await db
			.insertSelect(
				schema.products,
				sql`SELECT ${id}, ${db.workspaceId}, ${p.name}, ${p.categoryId ?? null}, NULL, ${p.price}, ${p.costPrice}, ${p.stock}, ${p.barcode ?? null}, ${p.sku ?? null}, NULL, datetime('now'), datetime('now') WHERE ${guard}`,
			)
			.returning()) as Product[];
		// no row back: the guard held it off (max is a number here)
		if (!inserted) {
			// max is a number here, so currentCount = max repeats the denial the SQL guard decided
			const denied = await assertWithinLimit(c, "products", max ?? 0);
			if (denied) return denied;
			throw new Error("product insert returned no row");
		}
	} catch (e) {
		const conflict = await codeConflict(db, e, parsed.data);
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

productRoutes.get(
	"/export",
	requirePermission("data.read", "product.read"),
	async (c) => {
		const db = createWorkspaceDb(c);
		const rows = await db
			.select({
				name: schema.products.name,
				category: schema.categories.name,
				sku: schema.products.sku,
				barcode: schema.products.barcode,
				price: schema.products.price,
				costPrice: schema.products.costPrice,
				stock: schema.products.stock,
			})
			.from(schema.products)
			.leftJoin(
				schema.categories,
				eq(schema.products.categoryId, schema.categories.id),
			)
			.where(isNull(schema.products.deletedAt))
			.orderBy(asc(schema.products.name));

		const csv = buildCsv(
			["name", "category", "sku", "barcode", "price", "cost_price", "stock"],
			rows.map((r) => [
				r.name,
				r.category ?? "",
				r.sku ?? "",
				r.barcode ?? "",
				r.price,
				r.costPrice ?? 0,
				r.stock,
			]),
		);

		return new Response(csv, {
			status: 200,
			headers: {
				"content-type": "text/csv; charset=utf-8",
				"content-disposition": 'attachment; filename="products.csv"',
			},
		});
	},
);

productRoutes.get(
	"/:id",
	requirePermission("data.read", "product.read"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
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
	},
);

productRoutes.patch("/:id", requirePermission("product.update"), async (c) => {
	const id = c.req.param("id");
	const body = await c.req.json().catch(() => null);
	const parsed = productUpdate.safeParse(body);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));

	const db = createWorkspaceDb(c);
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
			const history = db.insertSelect(
				schema.stockHistory,
				sql`SELECT ${crypto.randomUUID()}, workspace_id, id, ${c.get("user").id}, ${newStock} - stock, stock, ${newStock}, 'Manual adjustment', datetime('now') FROM products WHERE id = ${id} AND workspace_id = ${db.workspaceId} AND deleted_at IS NULL AND stock != ${newStock}`,
			);
			[, [updated]] = await db.batch([history, update]);
		}
	} catch (e) {
		const conflict = await codeConflict(db, e, parsed.data);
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
	const db = createWorkspaceDb(c);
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
		const db = createWorkspaceDb(c);
		const max = await limitOf(c, "products");
		// Count and update in one statement: concurrent restores cannot both pass the limit.
		const guard =
			max === undefined || max === Number.POSITIVE_INFINITY
				? undefined
				: sql`(SELECT COUNT(*) FROM products WHERE workspace_id = ${db.workspaceId} AND deleted_at IS NULL) < ${max}`;
		const [restored]: Product[] = await db
			.update(schema.products)
			.set({ deletedAt: null, updatedAt: new Date().toISOString() })
			.where(
				and(
					eq(schema.products.id, id),
					isNotNull(schema.products.deletedAt),
					guard,
				),
			)
			.returning();
		if (!restored) {
			const [trashed] = guard
				? await db
						.select({ id: schema.products.id })
						.from(schema.products)
						.where(
							and(
								eq(schema.products.id, id),
								isNotNull(schema.products.deletedAt),
							),
						)
						.limit(1)
				: [];
			// max is a number here, so currentCount = max repeats the denial the SQL guard decided
			const denied =
				trashed && (await assertWithinLimit(c, "products", max ?? 0));
			return denied || fail(c, "Product not found", 404);
		}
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
	requirePermission("product.update"),
	async (c) => {
		const id = c.req.param("id");
		const formData = await c.req.formData().catch(() => null);
		const file = formData?.get("image");
		if (!(file instanceof File)) return fail(c, "image file is required", 400);
		const validationError = validateImageUpload(file);
		if (validationError) return fail(c, validationError, 400);

		const db = createWorkspaceDb(c);
		const [exists] = await db
			.select({ id: schema.products.id })
			.from(schema.products)
			.where(
				and(eq(schema.products.id, id), isNull(schema.products.deletedAt)),
			);
		if (!exists) return fail(c, "Product not found", 404);

		const key = `products/${id}-${crypto.randomUUID()}`;
		const { key: stored, url: imageUrl } = await uploadAsset(
			c.env.R2,
			c.get("workspaceId"),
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
				await deleteAsset(c.env.R2, stored);
				throw err;
			});
		if (!updated) {
			await deleteAsset(c.env.R2, stored);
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
	requirePermission("product.update"),
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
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
	requirePermission("product.update"),
	async (c) => {
		const productId = c.req.param("product_id");
		const parsed = productOptionCreate.safeParse(
			await c.req.json().catch(() => null),
		);
		if (!parsed.success)
			return fail(c, "Validation error", 400, z.flattenError(parsed.error));
		const body = parsed.data;

		const db = createWorkspaceDb(c);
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
