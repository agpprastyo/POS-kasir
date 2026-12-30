// Zod-free on purpose: the web reads these in its first chunk (see package.json "./permissions").
/** Daftar permission tetap (#129, #639): role kustom hanya boleh menyusun dari daftar ini. Urutan = urutan kanonik. */
export const permissions = [
	"product.read",
	"product.create",
	"product.update",
	"product.delete",
	"category.read",
	"category.create",
	"category.update",
	"category.delete",
	"customer.read",
	"customer.create",
	"customer.update",
	"customer.delete",
	"promotion.read",
	"promotion.create",
	"promotion.update",
	"promotion.delete",
	"user.read",
	"user.create",
	"user.update",
	"user.delete",
	"pos.use",
	"data.read",
	"order.cancel",
	"order.refund",
	"report.view",
	"role.manage",
	"settings.manage",
	"activity_log.view",
	"activity_log.export",
] as const;

export type Permission = (typeof permissions)[number];

/** Nama role yang melewati semua cek permission (#129 keputusan 3). */
export const SUPER_ADMIN_ROLE = "super_admin";

const implied = (resource: string) =>
	[`${resource}.create`, `${resource}.update`, `${resource}.delete`] as const;

/** create/update/delete implies read of the same resource (#639); the only implication rule. */
const READ_IMPLIED_BY = new Map<Permission, Permission>(
	(["product", "category", "customer", "promotion", "user"] as const).flatMap(
		(r) => implied(r).map((p) => [p, `${r}.read`] as [Permission, Permission]),
	),
);

/** Closure of `perms` under the implication rule: deduped, canonical order, idempotent, never more than the closure. */
export function normalizePermissions(
	perms: readonly Permission[],
): Permission[] {
	const have = new Set(perms);
	for (const p of perms) {
		const read = READ_IMPLIED_BY.get(p);
		if (read) have.add(read);
	}
	return permissions.filter((p) => have.has(p));
}

/** Permission preset role bawaan, setara perilaku `admin`/`manager`/`cashier` lama (#639: starter template, hanya `super_admin` khusus). */
export const builtinRolePermissions: Record<string, readonly Permission[]> = {
	[SUPER_ADMIN_ROLE]: permissions,
	admin: [
		"product.read",
		"product.create",
		"product.update",
		"product.delete",
		"category.read",
		"category.create",
		"category.update",
		"category.delete",
		"customer.read",
		"customer.create",
		"customer.update",
		"customer.delete",
		"promotion.read",
		"promotion.create",
		"promotion.update",
		"promotion.delete",
		"user.read",
		"user.create",
		"user.update",
		"user.delete",
		"pos.use",
		"data.read",
		"order.cancel",
		"order.refund",
		"report.view",
		"settings.manage",
		"activity_log.view",
		"activity_log.export",
	],
	manager: [
		"product.read",
		"product.create",
		"product.update",
		"category.read",
		"category.create",
		"category.update",
		"category.delete",
		"customer.read",
		"customer.create",
		"customer.update",
		"customer.delete",
		"promotion.read",
		"promotion.create",
		"promotion.update",
		"promotion.delete",
		"user.read",
		"pos.use",
		"data.read",
		"order.cancel",
		"order.refund",
		"report.view",
	],
	cashier: ["pos.use", "data.read"],
};
