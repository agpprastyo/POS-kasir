import { z } from "zod";

/** Body `POST /categories` dan `PUT /categories/:id`. */
export const categoryCreate = z.object({
	name: z.string().min(1),
	// ponytail: omitted stays undefined (PUT keeps old value); "" or null clears to NULL.
	description: z
		.string()
		.trim()
		.max(200)
		.nullish()
		.transform((v) => (v === undefined ? undefined : v || null)),
});

/** Baris kategori di respons `GET/POST/PUT /categories` (kolom tabel `categories`). */
export const category = z.object({
	id: z.number().int(),
	name: z.string(),
	description: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

/** Data `GET /categories/count`. */
export const categoryCount = z.object({ count: z.number().int() });

export type Category = z.infer<typeof category>;
export type CategoryCreate = z.input<typeof categoryCreate>;
export type CategoryCount = z.infer<typeof categoryCount>;
