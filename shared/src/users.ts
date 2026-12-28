import { z } from "zod";
import type { Permission } from "./permissions";

/** Baris pengguna di respons `GET /users` dan `GET /users/:id` (tanpa kolom rahasia). */
export const user = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	roleId: z.string(),
	/** Nama role (dari tabel `roles`); bisa nama kustom. */
	role: z.string(),
	image: z.string().nullable(),
	isActive: z.boolean(),
	createdAt: z.string(),
});

/** Kunci top-level `user` di respons Better Auth (`sign-in/email`, `sign-in/social`, `sign-up/email`, `get-session`). Kontrak untuk klien Android; dijaga `api/test/auth-user-shape.contract.test.ts`. */
export const authUserKeys = [
	"id",
	"name",
	"email",
	"emailVerified",
	"image",
	"createdAt",
	"updatedAt",
	"roleId",
	"isActive",
	"twoFactorEnabled",
	"role",
] as const;

const email = z.string().trim().toLowerCase().pipe(z.email());

/**
 * Body `POST /users` (user.create). Kata sandi min 8 sama dengan Better Auth
 * (ganti/reset kata sandi); tidak pernah dikembalikan.
 * `roleId` adalah bentuk utama; `role` (nama role dari tabel `roles`) tetap
 * diterima sebagai kompatibilitas klien lama.
 */
export const userCreate = z
	.object({
		name: z.string().trim().min(1),
		email,
		password: z.string().min(8).max(128),
		roleId: z.string().min(1).optional(),
		role: z.string().min(1).optional(),
	})
	.refine((b) => b.roleId !== undefined || b.role !== undefined, {
		message: "roleId is required",
	});

/** Body `PUT /users/:id` (user.update): parsial, tanpa kata sandi. */
export const userUpdate = z
	.object({
		name: z.string().trim().min(1),
		email,
		roleId: z.string().min(1),
		role: z.string().min(1).optional(),
	})
	.partial();

/** Data `POST /users/:id/toggle-status`. */
export const userToggle = z.object({ id: z.string(), isActive: z.boolean() });

/** Respons `GET /me`: data diri sendiri. Tipe saja (tanpa zod) supaya chunk pertama web tetap kecil. */
export type Me = {
	id: string;
	name: string;
	email: string;
	role: string;
	roleId: string;
	permissions: Permission[];
	isSuperAdmin: boolean;
};

export type User = z.infer<typeof user>;
export type UserToggle = z.infer<typeof userToggle>;
export type UserCreate = z.input<typeof userCreate>;
export type UserUpdate = z.input<typeof userUpdate>;
