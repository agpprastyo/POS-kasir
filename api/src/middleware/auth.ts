import { WORKSPACE_HEADER } from "@pos-kasir/shared";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { createAuth } from "../lib/betterAuth";
import { DEFAULT_WORKSPACE_ID } from "../lib/db";
import { fail } from "../lib/response";
import { listMemberships, pickMembership } from "../lib/workspace";
import type { AppEnv, AuthUser, Permission } from "../types";

export const hasPermission = (user: AuthUser, permission: Permission) =>
	user.isSuperAdmin || user.permissions.includes(permission);

/** True when the user holds every permission in `perms` (super admin holds all). Anti-escalation guard for role assignment (#129 review). */
export const holdsAllPermissions = (
	user: AuthUser,
	perms: readonly Permission[],
) => user.isSuperAdmin || perms.every((p) => user.permissions.includes(p));

/** Session + deactivation checks shared by `requireAuth` and `requireSession`; a Response means "stop". */
async function authenticate(c: Context<AppEnv>) {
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
	return {
		user: session.user,
		sessionId: session.session.id,
		activeWorkspaceId: session.session.activeWorkspaceId,
	};
}

/**
 * Single injection point for the request workspace (#540): `X-Workspace-Id` header (checked
 * against membership), else the session's active workspace, else the user's only membership.
 * Permissions come from the member's role in that workspace, loaded fresh from the DB.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	const a = await authenticate(c);
	if (a instanceof Response) return a;

	const picked = pickMembership(
		await listMemberships(c.env.DB, a.user.id),
		c.req.header(WORKSPACE_HEADER)?.trim(),
		a.activeWorkspaceId,
	);
	if (!("membership" in picked)) {
		return fail(c, picked.message, 403, { code: picked.code });
	}
	const m = picked.membership;
	if (!m.roleName) {
		return fail(c, "Forbidden: invalid user role", 403);
	}

	c.set("workspaceId", m.workspaceId);
	c.set("user", {
		id: a.user.id,
		name: a.user.name,
		email: a.user.email,
		roleId: m.roleId,
		role: m.roleName,
		permissions: m.permissions,
		isSuperAdmin: m.roleName === "super_admin",
		image: a.user.image,
	});
	await next();
});

/** Session only, no workspace: lets a user with several workspaces list and switch before one is active. */
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
	const a = await authenticate(c);
	if (a instanceof Response) return a;
	c.set("auth", { userId: a.user.id, sessionId: a.sessionId });
	await next();
});

/** Passes when the caller holds at least one of `permissions` (super admin always). The list is kept on the middleware as `requires` so route tests read the real key instead of a copy. */
export function requirePermission(
	...permissions: [Permission, ...Permission[]]
) {
	const mw = createMiddleware<AppEnv>(async (c, next) => {
		const user = c.get("user");
		if (!user) {
			return fail(c, "Unauthorized", 401);
		}
		if (!permissions.some((p) => hasPermission(user, p))) {
			return fail(
				c,
				`Forbidden: requires ${permissions.join(", ")} permission${permissions.length > 1 ? " (any of)" : ""}`,
				403,
			);
		}
		await next();
	});
	return Object.assign(mw, { requires: permissions as readonly Permission[] });
}

/** Instance-wide features (backups hold the whole database): only the `default` workspace, i.e. the instance admin, may use them. Per-workspace backup is #541. */
export const requireInstanceWorkspace = createMiddleware<AppEnv>(
	async (c, next) => {
		if (c.get("workspaceId") !== DEFAULT_WORKSPACE_ID) {
			return fail(
				c,
				"Forbidden: instance-wide feature, default workspace only",
				403,
				{
					code: "INSTANCE_ONLY",
				},
			);
		}
		await next();
	},
);
