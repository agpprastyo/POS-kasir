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

const email = z.string().trim().toLowerCase().pipe(z.email());

/** Body `POST /users` (admin). Kata sandi min 8 sama dengan Better Auth (ganti/reset kata sandi); tidak pernah dikembalikan. */
export const userCreate = z.object({
	name: z.string().trim().min(1),
	email,
	password: z.string().min(8).max(128),
	role: userRole,
});

/** Body `PUT /users/:id` (admin): parsial, tanpa kata sandi. */
export const userUpdate = z.object({
	name: z.string().trim().min(1),
	email,
	role: userRole,
}).partial();

/** Data `POST /users/:id/toggle-status`. */
export const userToggle = z.object({ id: z.string(), isActive: z.boolean() });

export type User = z.infer<typeof user>;
export type UserToggle = z.infer<typeof userToggle>;
export type UserCreate = z.input<typeof userCreate>;
export type UserUpdate = z.input<typeof userUpdate>;
