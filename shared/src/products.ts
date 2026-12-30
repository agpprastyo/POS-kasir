import { z } from "zod";

/** Barcode/SKU: dipangkas, maks 64; string kosong atau null = tidak ada (disimpan `null`). */
const productCode = z
	.string()
	.trim()
	.max(64)
	.nullable()
	.transform((v) => v || null)
	.optional();

/** Kolom yang boleh diubah klien (`POST /products`, `PATCH /products/:id`). */
// Zod 4 `.partial()` tetap menerapkan `.default()`, jadi PATCH harus dari skema tanpa default.
export const productFields = z.object({
	name: z.string().min(1),
	categoryId: z.number().int().positive().optional(),
	price: z.number().int().nonnegative(),
	costPrice: z.number().int().nonnegative(),
	stock: z.number().int().nonnegative(),
	barcode: productCode,
	sku: productCode,
});

/** Body `POST /products`. */
export const productCreate = productFields.extend({
	costPrice: productFields.shape.costPrice.default(0),
	stock: productFields.shape.stock.default(0),
});

/** Body `PATCH /products/:id`: parsial. */
export const productUpdate = productFields.partial();

/** Body `POST /products/:product_id/options`. */
export const productOptionCreate = z.object({
	name: z.string().min(1),
	additionalPrice: z.number().int().nonnegative().optional(),
	groupName: z.string().trim().min(1).max(60).optional(),
	isRequired: z.boolean().optional(),
	maxSelect: z.number().int().min(1).max(20).optional(),
	stock: z.number().int().nonnegative().nullable().optional(),
});

/** Query `GET /products`. Tanpa `page`/`limit`: semua produk aktif (respons lama). `barcode`: cocok persis. `search`: nama/barcode/SKU (LIKE, tanpa beda huruf). `category_id`: kategori. */
export const productsQuery = z.object({
	page: z.coerce.number().int().min(1).optional(),
	limit: z.coerce.number().int().min(1).max(100).optional(),
	barcode: z.string().trim().min(1).max(64).optional(),
	search: z.string().trim().min(1).max(100).optional(),
	category_id: z.coerce.number().int().min(1).optional(),
});

/** Baris produk di respons `GET/POST/PATCH /products` (kolom tabel `products`). */
export const product = z.object({
	id: z.string(),
	name: z.string(),
	categoryId: z.number().int().nullable(),
	imageUrl: z.string().nullable(),
	price: z.number().int(),
	costPrice: z.number().int(),
	stock: z.number().int(),
	barcode: z.string().nullable(),
	sku: z.string().nullable(),
	deletedAt: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

/** Respons `GET /products?page=|limit=`: envelope + meta paging di samping `data`. */
export const productsPage = z.object({
	success: z.literal(true),
	message: z.string(),
	data: z.array(product),
	total: z.number().int(),
	page: z.number().int(),
	limit: z.number().int(),
});

/** Baris opsi produk (kolom tabel `product_options`). */
export const productOption = z.object({
	id: z.string(),
	productId: z.string(),
	name: z.string(),
	additionalPrice: z.number().int(),
	groupName: z.string(),
	isRequired: z.number().int(),
	maxSelect: z.number().int(),
	stock: z.number().int().nullable(),
	imageUrl: z.string().nullable(),
	deletedAt: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

/** Data `GET /products/:id`. */
export const productDetail = product.extend({
	options: z.array(productOption),
});

/** Data `POST /products/:id/image`. */
export const productImage = z.object({ imageUrl: z.string() });

/** Baris `GET /products/:id/stock-history` (kolom tabel `stock_history`). */
export const stockHistory = z.object({
	id: z.string(),
	productId: z.string(),
	userId: z.string().nullable(),
	changeAmount: z.number().int(),
	previousStock: z.number().int(),
	newStock: z.number().int(),
	reason: z.string(),
	createdAt: z.string(),
});

export type Product = z.infer<typeof product>;
export type ProductsQuery = z.input<typeof productsQuery>;
export type ProductsPage = z.infer<typeof productsPage>;
export type ProductOption = z.infer<typeof productOption>;
export type ProductDetail = z.infer<typeof productDetail>;
export type ProductImage = z.infer<typeof productImage>;
export type ProductCreate = z.input<typeof productCreate>;
export type ProductUpdate = z.infer<typeof productUpdate>;
export type ProductOptionCreate = z.input<typeof productOptionCreate>;
export type StockHistory = z.infer<typeof stockHistory>;
