import {
	type Permission,
	SUPER_ADMIN_ROLE,
	type User,
	type UserToggle,
	userCreate,
	userUpdate,
} from "@lokakas/shared";
import { hashPassword } from "better-auth/crypto";
import { and, desc, eq, exists, gt, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { schema } from "../db";
import { diffPermissions, logActivity } from "../lib/activity";
import {
	createWorkspaceDb,
	DEFAULT_WORKSPACE_ID,
	type WorkspaceDb,
} from "../lib/db";
import { assertWithinLimit, limitOf } from "../lib/features";
import { created, fail, ok } from "../lib/response";
import {
	holdsAllPermissions,
	requireAuth,
	requirePermission,
	requireSession,
} from "../middleware/auth";
import type { AppEnv, AuthUser } from "../types";

export const userRoutes = new Hono<AppEnv>();

userRoutes.use("*", requireAuth);

const publicUser = {
	id: schema.user.id,
	name: schema.user.name,
	email: schema.user.email,
	role: schema.roles.name,
	roleId: schema.workspaceMembers.roleId,
	image: schema.user.image,
	isActive: schema.user.isActive,
	createdAt: schema.user.createdAt,
};

const toUser = (r: { createdAt: Date } & Omit<User, "createdAt">): User => ({
	...r,
	createdAt: r.createdAt.toISOString(),
});

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const isEmailConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /UNIQUE constraint failed: user\.email/.test(
		src instanceof Error ? src.message : String(src),
	);
};

type RoleRef = { id: string; name: string; permissions: Permission[] };

/** Resolve `roleId` (preferred) or legacy `role` name to a role row; null if unknown. */
async function resolveRole(
	db: WorkspaceDb,
	input: { roleId?: string; role?: string },
): Promise<RoleRef | null> {
	const roleColumns = {
		id: schema.roles.id,
		name: schema.roles.name,
		permissions: schema.roles.permissions,
	};
	const toRef = (found?: {
		id: string;
		name: string;
		permissions: string[];
	}): RoleRef | null =>
		found ? { ...found, permissions: found.permissions as Permission[] } : null;

	if (input.roleId) {
		const [found] = await db
			.select(roleColumns)
			.from(schema.roles)
			.where(eq(schema.roles.id, input.roleId))
			.limit(1);
		return toRef(found);
	}
	if (input.role) {
		const [found] = await db
			.select(roleColumns)
			.from(schema.roles)
			.where(eq(schema.roles.name, input.role))
			.limit(1);
		return toRef(found);
	}
	return null;
}

const TARGET_FORBIDDEN =
	"Forbidden: cannot manage a user whose role has permissions you do not hold";

userRoutes.get("/", requirePermission("user.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const rows = await db
		.select(publicUser)
		.from(schema.workspaceMembers)
		.innerJoin(schema.user, eq(schema.workspaceMembers.userId, schema.user.id))
		.innerJoin(
			schema.roles,
			eq(schema.workspaceMembers.roleId, schema.roles.id),
		);
	return ok(c, rows.map(toUser));
});

userRoutes.get("/:id", requirePermission("user.read"), async (c) => {
	const db = createWorkspaceDb(c);
	const [found] = await db
		.select(publicUser)
		.from(schema.workspaceMembers)
		.innerJoin(schema.user, eq(schema.workspaceMembers.userId, schema.user.id))
		.innerJoin(
			schema.roles,
			eq(schema.workspaceMembers.roleId, schema.roles.id),
		)
		.where(eq(schema.user.id, c.req.param("id")))
		.limit(1);

	if (!found) return fail(c, "User not found", 404);
	return ok(c, toUser(found));
});

userRoutes.post("/", requirePermission("user.create"), async (c) => {
	const parsed = userCreate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { password, roleId, role, ...fields } = parsed.data;

	const db = createWorkspaceDb(c);
	const resolved = await resolveRole(db, { roleId, role });
	if (!resolved) return fail(c, "Invalid role", 400);
	// Only a super admin may create another super admin (#129).
	if (resolved.name === SUPER_ADMIN_ROLE && !c.get("user").isSuperAdmin) {
		return fail(
			c,
			"Forbidden: only a super admin can create a super admin",
			403,
		);
	}
	// Anti-escalation: cannot assign a role holding permissions the actor lacks.
	if (!holdsAllPermissions(c.get("user"), resolved.permissions)) {
		return fail(
			c,
			"Forbidden: cannot assign a role with permissions you do not hold",
			403,
		);
	}

	const [taken] = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.email, fields.email))
		.limit(1);
	if (taken) return fail(c, "Email already registered", 409);

	const id = crypto.randomUUID();
	const now = new Date();
	// No FK on user.role_id: a role deleted after resolveRole must fail the insert, so the user row
	// is INSERT..SELECT guarded on the role existing, and the account row on that user existing.
	const t = now.getTime();
	const max = await limitOf(c, "users");
	// Count and insert in one statement: concurrent creates cannot both pass the limit.
	const guard =
		max === undefined || max === Number.POSITIVE_INFINITY
			? ""
			: " AND (SELECT COUNT(*) FROM workspace_members m JOIN user u ON u.id = m.user_id WHERE m.workspace_id = ? AND u.is_active = 1) < ?";
	try {
		const [inserted] = await c.env.DB.batch([
			c.env.DB.prepare(
				"INSERT INTO user (id, name, email, email_verified, role_id, created_at, updated_at) SELECT ?, ?, ?, 1, id, ?, ? FROM roles WHERE id = ?" +
					guard,
			).bind(
				id,
				fields.name,
				fields.email,
				t,
				t,
				resolved.id,
				...(guard ? [db.workspaceId, max] : []),
			),
			c.env.DB.prepare(
				"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) SELECT ?, ?, 'credential', id, ?, ?, ? FROM user WHERE id = ?",
			).bind(crypto.randomUUID(), id, await hashPassword(password), t, t, id),
			// default: the 0012 trigger already did it (OR IGNORE); other workspaces need it explicit
			c.env.DB.prepare(
				"INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role_id) SELECT ?, id, role_id FROM user WHERE id = ?",
			).bind(db.workspaceId, id),
		]);
		// meta.changes also counts trigger writes, so success is "at least the user row"
		if (!inserted || inserted.meta.changes < 1) {
			// no row: the role vanished, or the limit guard held it off
			const [role] = await db
				.select({ id: schema.roles.id })
				.from(schema.roles)
				.where(eq(schema.roles.id, resolved.id))
				.limit(1);
			// max is a number here, so currentCount = max repeats the denial the SQL guard decided
			const denied = role && (await assertWithinLimit(c, "users", max ?? 0));
			return denied || fail(c, "Invalid role", 400);
		}
	} catch (e) {
		// concurrent insert of the same email passes the check above; the UNIQUE index decides
		if (isEmailConflict(e)) return fail(c, "Email already registered", 409);
		throw e;
	}

	logActivity(c, {
		action: "CREATE",
		entity: "USER",
		entityId: id,
		details: { email: fields.email, role: resolved.name },
	});
	return created(c, {
		id,
		...fields,
		role: resolved.name,
		roleId: resolved.id,
		image: null,
		isActive: true,
		createdAt: now.toISOString(),
	} satisfies User);
});

userRoutes.put("/:id", requirePermission("user.update"), async (c) => {
	const id = c.req.param("id");
	const parsed = userUpdate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { roleId, role, ...rest } = parsed.data;
	const changes = rest;
	const actor: AuthUser = c.get("user");

	const db = createWorkspaceDb(c);
	const [found] = await db
		.select({
			id: schema.user.id,
			roleId: schema.workspaceMembers.roleId,
			role: schema.roles.name,
			permissions: schema.roles.permissions,
		})
		.from(schema.workspaceMembers)
		.innerJoin(schema.user, eq(schema.workspaceMembers.userId, schema.user.id))
		.innerJoin(
			schema.roles,
			eq(schema.workspaceMembers.roleId, schema.roles.id),
		)
		.where(eq(schema.user.id, id))
		.limit(1);
	if (!found) return fail(c, "User not found", 404);
	const oldPermissions = found.permissions as Permission[];

	const wantsRoleChange = roleId !== undefined || role !== undefined;
	const resolved = wantsRoleChange
		? await resolveRole(db, { roleId, role })
		: null;
	if (wantsRoleChange && !resolved) {
		return fail(c, "Invalid role", 400);
	}
	const roleChanged = resolved !== null && resolved.id !== found.roleId;

	// Non-super admins cannot edit a super admin's profile at all (#129).
	if (found.role === SUPER_ADMIN_ROLE && !actor.isSuperAdmin) {
		return fail(c, "Forbidden: cannot edit a super admin", 403);
	}
	// Anti-escalation on the target: no editing a user whose role outranks the actor.
	if (!holdsAllPermissions(actor, oldPermissions)) {
		return fail(c, TARGET_FORBIDDEN, 403);
	}
	// Super admins cannot be demoted via API, not even by another super admin (#129).
	if (found.role === SUPER_ADMIN_ROLE && roleChanged) {
		return fail(c, "Forbidden: cannot change a super admin's role", 403);
	}
	if (
		resolved?.name === SUPER_ADMIN_ROLE &&
		!actor.isSuperAdmin &&
		roleChanged
	) {
		return fail(c, "Forbidden: only a super admin can grant super admin", 403);
	}
	// Anti-escalation: a changed role must not hold permissions the actor lacks.
	if (
		roleChanged &&
		resolved &&
		!holdsAllPermissions(actor, resolved.permissions)
	) {
		return fail(
			c,
			"Forbidden: cannot assign a role with permissions you do not hold",
			403,
		);
	}
	// Own role may be sent back unchanged (web dialog always sends it); only a change is rejected,
	// so the acting admin always stays admin and the last admin cannot be demoted
	if (actor.id === id && roleChanged) {
		return fail(c, "Cannot change your own role", 400);
	}

	if (changes.email) {
		const [taken] = await db
			.select({ id: schema.user.id })
			.from(schema.user)
			.where(and(eq(schema.user.email, changes.email), ne(schema.user.id, id)))
			.limit(1);
		if (taken) return fail(c, "Email already registered", 409);
	}

	try {
		const [updated] = await db
			.update(schema.user)
			.set({
				...changes,
				// user.role_id is the legacy single-role column: only the default workspace owns it
				...(resolved && db.workspaceId === DEFAULT_WORKSPACE_ID
					? { roleId: resolved.id }
					: {}),
				updatedAt: new Date(),
			})
			.where(
				and(
					eq(schema.user.id, id),
					// No FK on user.role_id: a role deleted since resolveRole must not be assigned.
					resolved
						? exists(
								db
									.select({ id: schema.roles.id })
									.from(schema.roles)
									.where(eq(schema.roles.id, resolved.id)),
							)
						: undefined,
				),
			)
			.returning({
				id: schema.user.id,
				name: schema.user.name,
				email: schema.user.email,
				roleId: schema.user.roleId,
				image: schema.user.image,
				isActive: schema.user.isActive,
				createdAt: schema.user.createdAt,
			});
		if (updated && resolved) {
			// requireAuth reads the role from the membership of the active workspace (scoped by db)
			await db
				.update(schema.workspaceMembers)
				.set({ roleId: resolved.id })
				.where(eq(schema.workspaceMembers.userId, id));
		}
		// the user was found above and is never hard-deleted, so with a role in play the guard failed
		if (!updated) {
			return resolved
				? fail(c, "Invalid role", 400)
				: fail(c, "User not found", 404);
		}
		logActivity(c, {
			action: "UPDATE",
			entity: "USER",
			entityId: id,
			details: {
				fields: Object.keys(parsed.data),
				...(roleChanged && resolved
					? {
							roleId: { old: found.roleId, new: resolved.id },
							permissions: diffPermissions(
								oldPermissions,
								resolved.permissions,
							),
						}
					: {}),
			},
		});
		return ok(
			c,
			toUser({
				...updated,
				roleId: resolved?.id ?? found.roleId,
				role: resolved?.name ?? found.role,
			}),
		);
	} catch (e) {
		if (isEmailConflict(e)) return fail(c, "Email already registered", 409);
		throw e;
	}
});

userRoutes.post(
	"/:id/toggle-status",
	requirePermission("user.update"),
	async (c) => {
		const id = c.req.param("id");
		const currentUser = c.get("user");
		if (currentUser?.id === id) {
			return fail(c, "Cannot toggle your own status", 400);
		}
		const db = createWorkspaceDb(c);
		const [found] = await db
			.select({
				id: schema.user.id,
				isActive: schema.user.isActive,
				role: schema.roles.name,
				permissions: schema.roles.permissions,
			})
			.from(schema.workspaceMembers)
			.innerJoin(
				schema.user,
				eq(schema.workspaceMembers.userId, schema.user.id),
			)
			.innerJoin(
				schema.roles,
				eq(schema.workspaceMembers.roleId, schema.roles.id),
			)
			.where(eq(schema.user.id, id))
			.limit(1);
		if (!found) return fail(c, "User not found", 404);
		if (found.role === SUPER_ADMIN_ROLE) {
			return fail(c, "Forbidden: cannot change a super admin's status", 403);
		}
		if (!holdsAllPermissions(currentUser, found.permissions as Permission[])) {
			return fail(c, TARGET_FORBIDDEN, 403);
		}

		const nextStatus = !found.isActive;
		// user.is_active is global, the limit is per workspace: with a resolver, a member of another workspace
		// would raise that workspace's active count unchecked, so reactivation is refused (409).
		// ponytail: pre-check, not part of the update statement; a membership added in between slips through. Add per-membership status when hosts need shared users.
		if (nextStatus && c.get("workspaceFeaturesResolver")) {
			const [shared] = await db
				.select({ id: schema.user.id })
				.from(schema.user)
				.where(
					and(
						eq(schema.user.id, id),
						sql`EXISTS (SELECT 1 FROM workspace_members WHERE user_id = ${id} AND workspace_id <> ${db.workspaceId})`,
					),
				)
				.limit(1);
			if (shared) {
				return fail(
					c,
					"User is a member of another workspace; reactivate it there",
					409,
					{ code: "member_of_other_workspace" },
				);
			}
		}
		const max = nextStatus ? await limitOf(c, "users") : undefined;
		// Reactivation counts and updates in one statement: concurrent ones cannot both pass the limit.
		const guard =
			max === undefined || max === Number.POSITIVE_INFINITY
				? undefined
				: sql`(SELECT COUNT(*) FROM workspace_members m JOIN user u ON u.id = m.user_id WHERE m.workspace_id = ${db.workspaceId} AND u.is_active = 1) < ${max}`;
		const [toggledRow] = await db
			.update(schema.user)
			.set({ isActive: nextStatus, updatedAt: new Date() })
			.where(and(eq(schema.user.id, id), guard))
			.returning({ id: schema.user.id });
		if (!toggledRow) {
			// A parallel reactivation won: the user is active already, answer the same outcome (idempotent).
			if (nextStatus) {
				const [now] = await db
					.select({ isActive: schema.user.isActive })
					.from(schema.user)
					.where(eq(schema.user.id, id))
					.limit(1);
				if (now?.isActive) {
					const same: UserToggle = { id, isActive: true };
					return ok(c, same, "User status toggled");
				}
			}
			// max is a number here, so currentCount = max repeats the denial the SQL guard decided
			return (
				(await assertWithinLimit(c, "users", max ?? 0)) ||
				fail(c, "User not found", 404)
			);
		}

		if (!nextStatus) {
			await db.delete(schema.session).where(eq(schema.session.userId, id));
		}

		logActivity(c, {
			action: "UPDATE",
			entity: "USER",
			entityId: id,
			details: { isActive: nextStatus },
		});
		const toggled: UserToggle = { id, isActive: nextStatus };
		return ok(c, toggled, "User status toggled");
	},
);

userRoutes.delete("/:id", requirePermission("user.delete"), async (c) => {
	const id = c.req.param("id");
	const currentUser = c.get("user");
	const isSelf = currentUser?.id === id;
	if (isSelf && !currentUser?.isSuperAdmin) {
		return fail(c, "Cannot delete your own account", 400);
	}
	const db = createWorkspaceDb(c);
	const [found] = await db
		.select({
			id: schema.user.id,
			role: schema.roles.name,
			permissions: schema.roles.permissions,
		})
		.from(schema.workspaceMembers)
		.innerJoin(schema.user, eq(schema.workspaceMembers.userId, schema.user.id))
		.innerJoin(
			schema.roles,
			eq(schema.workspaceMembers.roleId, schema.roles.id),
		)
		.where(eq(schema.user.id, id))
		.limit(1);
	if (!found) return fail(c, "User not found", 404);
	if (found.role === SUPER_ADMIN_ROLE) {
		if (!isSelf) {
			return fail(c, "Forbidden: cannot delete a super admin", 403);
		}
		const [{ count: saCount = 0 } = { count: 0 }] = await db
			.select({ count: sql<number>`count(*)` })
			.from(schema.workspaceMembers)
			.innerJoin(
				schema.user,
				eq(schema.workspaceMembers.userId, schema.user.id),
			)
			.innerJoin(
				schema.roles,
				eq(schema.workspaceMembers.roleId, schema.roles.id),
			)
			.where(
				and(
					eq(schema.roles.name, SUPER_ADMIN_ROLE),
					eq(schema.user.isActive, true),
				),
			);
		if (saCount <= 1) {
			return fail(c, "Cannot delete the last super admin", 400);
		}
	} else if (isSelf) {
		return fail(c, "Cannot delete your own account", 400);
	}
	if (!holdsAllPermissions(currentUser, found.permissions as Permission[])) {
		return fail(c, TARGET_FORBIDDEN, 403);
	}

	const [deactivated] = await db
		.update(schema.user)
		.set({ isActive: false, updatedAt: new Date() })
		.where(eq(schema.user.id, id))
		.returning({ id: schema.user.id });
	if (!deactivated) return fail(c, "User not found", 404);
	await db.delete(schema.session).where(eq(schema.session.userId, id));
	logActivity(c, { action: "DELETE", entity: "USER", entityId: id });
	return ok(c, null, "User deactivated");
});

userRoutes.delete("/:id/mfa", requirePermission("user.update"), async (c) => {
	const actor = c.get("user");
	if (!actor.isSuperAdmin) {
		return fail(c, "Forbidden: only a super admin can reset MFA", 403);
	}
	const id = c.req.param("id");
	const db = createWorkspaceDb(c);
	const [found] = await db
		.select({ id: schema.user.id })
		.from(schema.workspaceMembers)
		.innerJoin(schema.user, eq(schema.workspaceMembers.userId, schema.user.id))
		.where(eq(schema.user.id, id))
		.limit(1);
	if (!found) return fail(c, "User not found", 404);

	await db.batch([
		db.delete(schema.twoFactor).where(eq(schema.twoFactor.userId, id)),
		db
			.update(schema.user)
			.set({ twoFactorEnabled: false, updatedAt: new Date() })
			.where(eq(schema.user.id, id)),
		db.delete(schema.session).where(eq(schema.session.userId, id)),
	]);

	logActivity(c, {
		action: "UPDATE",
		entity: "USER",
		entityId: id,
		details: { event: "MFA_RESET" },
	});
	return ok(c, null, "MFA reset successfully");
});

userRoutes.get(
	"/:id/sessions",
	requirePermission("user.read"),
	requireSession,
	async (c) => {
		const id = c.req.param("id");
		const db = createWorkspaceDb(c);
		const [found] = await db
			.select({ id: schema.user.id })
			.from(schema.workspaceMembers)
			.innerJoin(
				schema.user,
				eq(schema.workspaceMembers.userId, schema.user.id),
			)
			.where(eq(schema.user.id, id))
			.limit(1);
		if (!found) return fail(c, "User not found", 404);

		const currentSessionId = c.get("auth").sessionId;
		const now = new Date();
		const rows = await db
			.select({
				id: schema.session.id,
				ipAddress: schema.session.ipAddress,
				userAgent: schema.session.userAgent,
				createdAt: schema.session.createdAt,
				updatedAt: schema.session.updatedAt,
				expiresAt: schema.session.expiresAt,
			})
			.from(schema.session)
			.where(
				and(eq(schema.session.userId, id), gt(schema.session.expiresAt, now)),
			)
			.orderBy(desc(schema.session.updatedAt));

		return ok(
			c,
			rows.map((row) => ({
				id: row.id,
				ipAddress: row.ipAddress ?? null,
				userAgent: row.userAgent ?? null,
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
				expiresAt: row.expiresAt.toISOString(),
				isCurrent: row.id === currentSessionId,
			})),
		);
	},
);

userRoutes.delete(
	"/:id/sessions/:sessionId",
	requirePermission("user.update"),
	async (c) => {
		const id = c.req.param("id");
		const sessionId = c.req.param("sessionId");
		const db = createWorkspaceDb(c);
		const [found] = await db
			.select({ id: schema.user.id })
			.from(schema.workspaceMembers)
			.innerJoin(
				schema.user,
				eq(schema.workspaceMembers.userId, schema.user.id),
			)
			.where(eq(schema.user.id, id))
			.limit(1);
		if (!found) return fail(c, "User not found", 404);

		const [deleted] = await db
			.delete(schema.session)
			.where(
				and(eq(schema.session.id, sessionId), eq(schema.session.userId, id)),
			)
			.returning({ id: schema.session.id });
		if (!deleted) return fail(c, "Session not found", 404);

		logActivity(c, {
			action: "DELETE",
			entity: "USER",
			entityId: id,
			details: { event: "SESSION_REVOKED", sessionId },
		});
		return ok(c, null, "Session revoked");
	},
);
