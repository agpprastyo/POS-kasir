// Zod-free on purpose: the web reads these in its first chunk (see package.json "./permissions").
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
] as const;

export type Permission = (typeof permissions)[number];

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
