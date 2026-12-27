import {
	permissions as allPermissions,
	builtinRolePermissions,
	type Permission,
	SUPER_ADMIN_ROLE,
} from "@lokakas/shared/permissions";

export type AccessUser = { role?: string; permissions?: readonly string[] };

/** `"any"` = every signed-in user; an array = any one of the listed permissions; `{ all }` = every listed permission. */
export type Need =
	| Permission
	| "any"
	| readonly Permission[]
	| { readonly all: readonly Permission[] };

/**
 * The one place that decides which permissions the signed-in user holds.
 * `permissions` comes from `GET /api/v1/me`. A user without it (not loaded) falls back to the built-in role
 * preset; custom roles get none = default deny.
 */
export function permissionsOf(
	user: AccessUser | null | undefined,
): readonly string[] {
	if (!user?.role) return [];
	if (user.role === SUPER_ADMIN_ROLE) return allPermissions;
	return user.permissions ?? builtinRolePermissions[user.role] ?? [];
}

export function hasPermission(
	user: AccessUser | null | undefined,
	need: Need,
): boolean {
	if (!user?.role) return false;
	if (need === "any" || user.role === SUPER_ADMIN_ROLE) return true;
	const have = permissionsOf(user);
	if (typeof need === "object" && "all" in need)
		return need.all.every((p) => have.includes(p));
	return (typeof need === "string" ? [need] : need).some((p) =>
		have.includes(p),
	);
}
