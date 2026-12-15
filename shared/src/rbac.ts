import { z } from "zod";

/** Daftar permission tetap (#129): role kustom hanya boleh menyusun dari daftar ini. */
export const permissions = [
	"product.write",
	"product.delete",
	"category.write",
	"customer.write",
	"promotion.write",
	"order.cancel",
	"order.refund",
	"report.view",
	"user.view",
	"user.manage",
	"role.manage",
	"settings.manage",
	"activity_log.view",
	"backup.manage",
] as const;

export const permission = z.enum(permissions);
export type Permission = z.infer<typeof permission>;

/** Nama role yang melewati semua cek permission (#129 keputusan 3). */
export const SUPER_ADMIN_ROLE = "super_admin";

/** Permission preset role bawaan, setara perilaku `admin`/`manager`/`cashier` lama. */
export const builtinRolePermissions: Record<string, readonly Permission[]> = {
	[SUPER_ADMIN_ROLE]: permissions,
	admin: [
		"product.write",
		"product.delete",
		"category.write",
		"customer.write",
		"promotion.write",
		"order.cancel",
		"order.refund",
		"report.view",
		"user.view",
		"user.manage",
		"settings.manage",
		"activity_log.view",
	],
	manager: [
		"product.write",
		"category.write",
		"customer.write",
		"promotion.write",
		"order.cancel",
		"order.refund",
		"report.view",
		"user.view",
	],
	cashier: [],
};

/** Baris role di respons API (`GET /roles`). */
export const role = z.object({
	id: z.string(),
	name: z.string(),
	permissions: z.array(permission),
	isSystem: z.boolean(),
});

/** Body `POST /roles` (role.manage). */
export const roleCreate = z.object({
	name: z.string().trim().min(1).max(64),
	permissions: z.array(permission),
});

/** Body `PUT /roles/:id` (role.manage): parsial. */
export const roleUpdate = roleCreate.partial();

export type Role = z.infer<typeof role>;
export type RoleCreate = z.infer<typeof roleCreate>;
export type RoleUpdate = z.infer<typeof roleUpdate>;
