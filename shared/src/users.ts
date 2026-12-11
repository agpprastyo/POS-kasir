import { z } from "zod";

export const userRole = z.enum(["admin", "manager", "cashier"]);
export type UserRole = z.infer<typeof userRole>;

/** Baris pengguna di respons `GET /users` dan `GET /users/:id` (tanpa kolom rahasia). */
export const user = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	role: userRole,
	image: z.string().nullable(),
	isActive: z.boolean(),
	createdAt: z.string(),
});

/** Data `POST /users/:id/toggle-status`. */
export const userToggle = z.object({ id: z.string(), isActive: z.boolean() });

export type User = z.infer<typeof user>;
export type UserToggle = z.infer<typeof userToggle>;
