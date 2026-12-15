import {
	type Permission,
	permissions,
	type Role,
	roleCreate,
	roleUpdate,
	SUPER_ADMIN_ROLE,
} from "@pos-kasir/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requirePermission } from "../middleware/auth";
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
	return /UNIQUE constraint failed: roles\.name/.test(
		src instanceof Error ? src.message : String(src),
	);
};

roleRoutes.get("/permissions", requirePermission("role.manage"), (c) =>
	ok(c, [...permissions]),
);

roleRoutes.get("/", requirePermission("role.manage"), async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db.select().from(schema.roles);
	return ok(c, rows.map(toRole));
});

roleRoutes.post("/", requirePermission("role.manage"), async (c) => {
	const parsed = roleCreate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { name, permissions: perms } = parsed.data;
	if (name === SUPER_ADMIN_ROLE) {
		return fail(c, "Role name is reserved", 400);
	}

	const db = createDb(c.env.DB);
	const id = crypto.randomUUID();
	try {
		await db.insert(schema.roles).values({
			id,
			name,
			permissions: [...new Set(perms)],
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
		details: { name, permissions: perms },
	});
	return created(c, {
		id,
		name,
		permissions: perms,
		isSystem: false,
	} satisfies Role);
});

roleRoutes.put("/:id", requirePermission("role.manage"), async (c) => {
	const id = c.req.param("id");
	const parsed = roleUpdate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const changes = parsed.data;

	const db = createDb(c.env.DB);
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

	try {
		const [updated] = await db
			.update(schema.roles)
			.set({
				...(changes.name ? { name: changes.name } : {}),
				...(changes.permissions
					? { permissions: [...new Set(changes.permissions)] }
					: {}),
				updatedAt: new Date().toISOString(),
			})
			.where(eq(schema.roles.id, id))
			.returning();
		if (!updated) return fail(c, "Role not found", 404);

		// Keep the legacy users.role name in sync (#357 removes the column).
		if (changes.name && changes.name !== found.name) {
			await db
				.update(schema.user)
				.set({ role: changes.name })
				.where(eq(schema.user.roleId, id));
		}

		logActivity(c, {
			action: "UPDATE",
			entity: "ROLE",
			entityId: id,
			details: { fields: Object.keys(changes) },
		});
		return ok(c, toRole(updated));
	} catch (e) {
		if (isNameConflict(e)) return fail(c, "Role name already exists", 409);
		throw e;
	}
});

roleRoutes.delete("/:id", requirePermission("role.manage"), async (c) => {
	const id = c.req.param("id");
	const db = createDb(c.env.DB);
	const [found] = await db
		.select()
		.from(schema.roles)
		.where(eq(schema.roles.id, id))
		.limit(1);
	if (!found) return fail(c, "Role not found", 404);
	if (found.isSystem) {
		return fail(c, "Cannot delete a system role", 403);
	}

	const [assigned] = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.roleId, id))
		.limit(1);
	if (assigned) return fail(c, "Role is in use", 409);

	await db.delete(schema.roles).where(eq(schema.roles.id, id));
	logActivity(c, { action: "DELETE", entity: "ROLE", entityId: id });
	return ok(c, null, "Role deleted");
});
