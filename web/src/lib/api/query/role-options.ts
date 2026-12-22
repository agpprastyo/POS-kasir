import { builtinRolePermissions, SUPER_ADMIN_ROLE } from "@pos-kasir/shared";
import { useRolesQuery } from "./roles";

/** Label for a role name: translated for built-in roles, shown as typed for custom ones (a dot in a custom name must not become an i18n path). */
export const roleLabel = (t: (k: string) => string, name: string) =>
	Object.hasOwn(builtinRolePermissions, name) ? t(`users.roles.${name}`) : name;

export type RoleOption = { id: string; name: string };

// ids of the built-in rows seeded by migration 0007_rbac.sql
const builtinOptions: RoleOption[] = Object.keys(builtinRolePermissions)
	.filter((n) => n !== SUPER_ADMIN_ROLE)
	.map((name) => ({ id: `role-${name}`, name }));

/**
 * Roles a user can be given. Needs `GET /roles` (role.manage); without it only the
 * built-in roles are offered.
 * ponytail: custom roles for a user.manage holder without role.manage need an API list they may read; ask the owner.
 */
export function useRoleOptions(): RoleOption[] {
	const { data, isAllowed } = useRolesQuery();
	return isAllowed && data
		? data.map(({ id, name }) => ({ id, name }))
		: builtinOptions;
}
