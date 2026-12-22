import { z } from "zod";

/** Kolom yang boleh diubah klien (`POST /customers`; `PUT` memakai versi parsial). */
export const customerFields = z.object({
	name: z.string().min(1),
	phone: z.string().optional(),
	email: z.email().optional(),
	address: z.string().optional(),
});

/** Body `POST /customers`. */
export const customerCreate = customerFields;

/** Body `PUT /customers/:id`: parsial. */
export const customerUpdate = customerFields.partial();

/** Batas `limit` `GET /customers`; nilai lebih besar dijepit ke sini. */
export const CUSTOMERS_MAX_LIMIT = 100;

/** Query `GET /customers`. Tanpa `q`/`limit`: semua pelanggan (respons lama). `q` >= 2 huruf: nama/telepon (LIKE, tanpa beda huruf); `q` lebih pendek: daftar terbaru. `limit` default 50, dijepit ke 100. */
export const customersQuery = z.object({
	q: z.string().trim().max(100).optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.transform((n) => Math.min(n, CUSTOMERS_MAX_LIMIT))
		.optional(),
});

/** Baris pelanggan di respons `GET/POST/PUT /customers` (kolom tabel `customers`). */
export const customer = z.object({
	id: z.string(),
	name: z.string(),
	phone: z.string().nullable(),
	email: z.string().nullable(),
	address: z.string().nullable(),
	points: z.number().int(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

export type Customer = z.infer<typeof customer>;
export type CustomerCreate = z.input<typeof customerCreate>;
export type CustomerUpdate = z.input<typeof customerUpdate>;
export type CustomersQuery = z.input<typeof customersQuery>;
