import {
	normalizePermissions,
	type Permission,
	permissions,
	type Role,
	roleCreate,
	roleUpdate,
	SUPER_ADMIN_ROLE,
} from "@pos-kasir/shared";
import { and, eq, notExists } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import * as z from "zod";
import { schema } from "../db";
import { diffPermissions, logActivity } from "../lib/activity";
import { createWorkspaceDb } from "../lib/db";
import { requireFeature } from "../lib/features";
import { created, fail, ok } from "../lib/response";
import {
	hasPermission,
	holdsAllPermissions,
	requireAuth,
	requirePermission,
} from "../middleware/auth";
import type { AppEnv } from "../types";

export const roleRoutes = new Hono<AppEnv>();

roleRoutes.use("*", requireAuth);

type RoleRow = typeof schema.roles.$inferSelect;

const toRole = (r: RoleRow): Role => ({
	id: r.id,
	name: r.name,
	permissions: r.permissions as Permission[],
	isSystem: r.isSystem,
});

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const isNameConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /UNIQUE constraint failed: roles\.workspace_id, roles\.name/.test(
		src instanceof Error ? src.message : String(src),
	);
};

roleRoutes.get("/permissions", requirePermission("role.manage"), (c) =>
	ok(c, [...permissions]),
);

// The user form needs the role list: user.create/user.update may read it, only role.manage may change it (#357).
const canListRoles = createMiddleware<AppEnv>(async (c, next) => {
	const user = c.get("user");
	if (
		!hasPermission(user, "role.manage") &&
		!hasPermission(user, "user.create") &&
		!hasPermission(user, "user.update")
	)
		return fail(
			c,
			"Forbidden: requires role.manage, user.create or user.update permission",
			403,
		);
	await next();
});

roleRoutes.get("/", canListRoles, async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db.select().from(schema.roles).orderBy(schema.roles.id);
	return ok(c, rows.map(toRole));
});

// rbac.custom_roles gates writes only; GET /roles and the system roles stay readable.
const customRolesWrite = [
	requirePermission("role.manage"),
	requireFeature("rbac.custom_roles"),
] as const;
roleRoutes.on(["POST"], "/", ...customRolesWrite);
roleRoutes.on(["PUT", "DELETE"], "/:id", ...customRolesWrite);

roleRoutes.post("/", requirePermission("role.manage"), async (c) => {
	const parsed = roleCreate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { name } = parsed.data;
	// Never trust the client: store the implication closure only (#639).
	const uniquePerms = normalizePermissions(parsed.data.permissions);
	if (name === SUPER_ADMIN_ROLE) {
		return fail(c, "Role name is reserved", 400);
	}
	// Anti-escalation: cannot mint a role holding permissions the actor lacks.
	if (!holdsAllPermissions(c.get("user"), uniquePerms)) {
		return fail(
			c,
			"Forbidden: cannot create a role with permissions you do not hold",
			403,
		);
	}
	const db = createWorkspaceDb(c);
	const id = crypto.randomUUID();
	try {
		await db.insert(schema.roles).values({
			id,
			name,
			permissions: uniquePerms,
			isSystem: false,
		});
	} catch (e) {
		if (isNameConflict(e)) return fail(c, "Role name already exists", 409);
		throw e;
	}

	logActivity(c, {
		action: "CREATE",
		entity: "ROLE",
		entityId: id,
		details: { name, permissions: uniquePerms },
	});
	return created(c, {
		id,
		name,
		permissions: uniquePerms,
		isSystem: false,
	} satisfies Role);
});

roleRoutes.put("/:id", requirePermission("role.manage"), async (c) => {
	const id = c.req.param("id");
	const parsed = roleUpdate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const changes = {
		...parsed.data,
		...(parsed.data.permissions && {
			permissions: normalizePermissions(parsed.data.permissions),
		}),
	};

	const db = createWorkspaceDb(c);
	const [found] = await db
		.select()
		.from(schema.roles)
		.where(eq(schema.roles.id, id))
		.limit(1);
	if (!found) return fail(c, "Role not found", 404);
	if (found.name === SUPER_ADMIN_ROLE) {
		return fail(c, "Cannot modify the super admin role", 403);
	}
	if (changes.name === SUPER_ADMIN_ROLE) {
		return fail(c, "Role name is reserved", 400);
	}
	// Anti-escalation: cannot widen a role with permissions the actor lacks.
	if (
		changes.permissions &&
		!holdsAllPermissions(c.get("user"), changes.permissions)
	) {
		return fail(
			c,
			"Forbidden: cannot grant a role permissions you do not hold",
			403,
		);
	}

	try {
		const [updated] = await db
			.update(schema.roles)
			.set({
				...(changes.name ? { name: changes.name } : {}),
				...(changes.permissions ? { permissions: changes.permissions } : {}),
				updatedAt: new Date().toISOString(),
			})
			.where(eq(schema.roles.id, id))
			.returning();
		if (!updated) return fail(c, "Role not found", 404);

		logActivity(c, {
			action: "UPDATE",
			entity: "ROLE",
			entityId: id,
			details: {
				fields: Object.keys(changes),
				...(changes.permissions
					? {
							permissions: diffPermissions(
								found.permissions,
								updated.permissions,
							),
						}
					: {}),
			},
		});
		return ok(c, toRole(updated));
	} catch (e) {
		if (isNameConflict(e)) return fail(c, "Role name already exists", 409);
		throw e;
	}
});

roleRoutes.delete("/:id", requirePermission("role.manage"), async (c) => {
	const id = c.req.param("id");
	const db = createWorkspaceDb(c);
	const [found] = await db
		.select()
		.from(schema.roles)
		.where(eq(schema.roles.id, id))
		.limit(1);
	if (!found) return fail(c, "Role not found", 404);
	if (found.isSystem) {
		return fail(c, "Cannot delete a system role", 403);
	}

	// One statement: the in-use check and the delete cannot be split by a concurrent user write.
	const [deleted] = await db
		.delete(schema.roles)
		.where(
			and(
				eq(schema.roles.id, id),
				notExists(
					db
						.select({ id: schema.user.id })
						.from(schema.user)
						.where(eq(schema.user.roleId, id)),
				),
				notExists(
					db
						.select({ id: schema.workspaceMembers.userId })
						.from(schema.workspaceMembers)
						.where(eq(schema.workspaceMembers.roleId, id)),
				),
			),
		)
		.returning({ id: schema.roles.id });
	if (!deleted) return fail(c, "Role is in use", 409);
	logActivity(c, { action: "DELETE", entity: "ROLE", entityId: id });
	return ok(c, null, "Role deleted");
});
