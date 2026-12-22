import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { createDb, schema } from "../db";
import { createAuth } from "../lib/betterAuth";
import { DEFAULT_WORKSPACE_ID } from "../lib/db";
import { fail } from "../lib/response";
import type { AppEnv, AuthUser, Permission } from "../types";

export const hasPermission = (user: AuthUser, permission: Permission) =>
	user.isSuperAdmin || user.permissions.includes(permission);

/** True when the user holds every permission in `perms` (super admin holds all). Anti-escalation guard for role assignment (#129 review). */
export const holdsAllPermissions = (
	user: AuthUser,
	perms: readonly Permission[],
) => user.isSuperAdmin || perms.every((p) => user.permissions.includes(p));

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	if (!c.env.BETTER_AUTH_SECRET) {
		return fail(c, "Server misconfigured: BETTER_AUTH_SECRET missing", 500);
	}

	const auth = createAuth(c.env);
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session?.user) {
		return fail(c, "Unauthorized: invalid or missing session", 401);
	}

	if ((session.user as { isActive?: boolean }).isActive === false) {
		return fail(c, "Forbidden: account is deactivated", 403);
	}

	const roleId = (session.user as { roleId?: unknown }).roleId;
	if (typeof roleId !== "string" || !roleId) {
		return fail(c, "Forbidden: invalid user role", 403);
	}

	// Permission dimuat fresh dari DB: perubahan role berlaku tanpa login ulang.
	const [roleRow] = await createDb(c.env.DB)
		.select({ name: schema.roles.name, permissions: schema.roles.permissions })
		.from(schema.roles)
		.where(eq(schema.roles.id, roleId))
		.limit(1);
	if (!roleRow) {
		return fail(c, "Forbidden: invalid user role", 403);
	}

	// Single injection point for the request workspace; #540 replaces this with the session's active workspace.
	c.set("workspaceId", DEFAULT_WORKSPACE_ID);
	c.set("user", {
		id: session.user.id,
		name: session.user.name,
		email: session.user.email,
		roleId,
		role: roleRow.name,
		permissions: roleRow.permissions as Permission[],
		isSuperAdmin: roleRow.name === "super_admin",
		image: session.user.image,
	});
	await next();
});

export function requirePermission(permission: Permission) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const user = c.get("user");
		if (!user) {
			return fail(c, "Unauthorized", 401);
		}
		if (!hasPermission(user, permission)) {
			return fail(c, `Forbidden: requires ${permission} permission`, 403);
		}
		await next();
	});
}
