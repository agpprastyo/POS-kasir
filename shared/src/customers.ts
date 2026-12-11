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
