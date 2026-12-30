import type { Permission } from "@lokakas/shared/permissions";

/** Resources shown as a read/create/update/delete grid in the role form; every other permission is a single checkbox. */
export const MATRIX_RESOURCES = [
	"product",
	"category",
	"customer",
	"promotion",
	"user",
] as const;
export const MATRIX_ACTIONS = ["read", "create", "update", "delete"] as const;

export const SINGLE_PERMISSIONS = [
	"pos.use",
	"data.read",
	"order.cancel",
	"order.refund",
	"report.view",
	"role.manage",
	"settings.manage",
	"activity_log.view",
	"activity_log.export",
] as const satisfies readonly Permission[];

export const cellOf = (
	r: (typeof MATRIX_RESOURCES)[number],
	a: (typeof MATRIX_ACTIONS)[number],
) => `${r}.${a}` as Permission;
