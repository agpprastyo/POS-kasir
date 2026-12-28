import type { Permission, WorkspaceErrorCode } from "@lokakas/shared";
import { and, eq, isNull } from "drizzle-orm";
import { createDb, schema } from "../db";

export const listWorkspaces = (d1: D1Database) =>
	createDb(d1)
		.select({
			id: schema.workspaces.id,
			name: schema.workspaces.name,
			slug: schema.workspaces.slug,
		})
		.from(schema.workspaces)
		.orderBy(schema.workspaces.name, schema.workspaces.id);

export const setActiveWorkspace = (
	d1: D1Database,
	sessionId: string,
	workspaceId: string,
) =>
	createDb(d1)
		.update(schema.session)
		.set({ activeWorkspaceId: workspaceId })
		.where(eq(schema.session.id, sessionId));

/** One workspace the user belongs to, with their role there (`workspace_members`, #540). */
export type Membership = {
	workspaceId: string;
	roleId: string;
	roleName: string | null;
	permissions: Permission[];
};

/** Every membership of a user. Deliberately unscoped: it decides which workspace the request gets. */
export async function listMemberships(
	d1: D1Database,
	userId: string,
): Promise<Membership[]> {
	const m = schema.workspaceMembers;
	const rows = await createDb(d1)
		.select({
			workspaceId: m.workspaceId,
			roleId: m.roleId,
			roleName: schema.roles.name,
			permissions: schema.roles.permissions,
		})
		.from(m)
		.leftJoin(schema.roles, eq(schema.roles.id, m.roleId))
		.where(eq(m.userId, userId))
		.orderBy(m.workspaceId);
	return rows.map((r) => ({
		...r,
		permissions: (r.permissions ?? []) as Permission[],
	}));
}

const DENIED: Record<WorkspaceErrorCode, string> = {
	WORKSPACE_NOT_MEMBER: "Forbidden: not a member of this workspace",
	WORKSPACE_REQUIRED: "Forbidden: select a workspace first",
	NO_WORKSPACE: "Forbidden: user belongs to no workspace",
};

export type Picked =
	| { membership: Membership }
	| { code: WorkspaceErrorCode; message: string };

/**
 * Active workspace of a request: header, then the session's choice, then the only membership.
 * A stale session choice (no longer a member) counts as unset; a header never falls back.
 */
export function pickMembership(
	memberships: Membership[],
	header?: string,
	stored?: string | null,
): Picked {
	const deny = (code: WorkspaceErrorCode): Picked => ({
		code,
		message: DENIED[code],
	});
	const find = (id: string) => memberships.find((m) => m.workspaceId === id);
	if (header) {
		const m = find(header);
		return m ? { membership: m } : deny("WORKSPACE_NOT_MEMBER");
	}
	const chosen = stored ? find(stored) : undefined;
	if (chosen) return { membership: chosen };
	const [only] = memberships;
	if (memberships.length === 1 && only) return { membership: only };
	return deny(memberships.length ? "WORKSPACE_REQUIRED" : "NO_WORKSPACE");
}

/** Resolved value for `get-session`: the session's choice if still valid, else the only membership, else null. */
export function resolveActiveWorkspaceId(
	memberships: Membership[],
	stored?: string | null,
): string | null {
	const picked = pickMembership(memberships, undefined, stored);
	return "membership" in picked ? picked.membership.workspaceId : null;
}

/** Workspaces that hold an order with this number (Midtrans webhook has no session). Unscoped on purpose. */
export async function findOrderWorkspaces(
	d1: D1Database,
	orderNumber: string,
): Promise<string[]> {
	const rows = await createDb(d1)
		.select({ workspaceId: schema.orders.workspaceId })
		.from(schema.orders)
		.where(eq(schema.orders.orderNumber, orderNumber))
		.limit(2);
	return rows.map((r) => r.workspaceId);
}

/**
 * Create a new workspace and assign `super_admin` membership when a newly
 * authenticated user has no existing memberships (#544).
 */
export async function provisionUserWorkspace(
	d1: D1Database,
	user: { id: string; name?: string | null; email?: string | null },
	permissions: readonly Permission[],
): Promise<string | null> {
	const existing = await listMemberships(d1, user.id);
	if (existing.length > 0) return null;

	const db = createDb(d1);
	const workspaceId = crypto.randomUUID();
	const roleId = `role-sa-${workspaceId.slice(0, 8)}`;
	const label = user.name?.trim() || user.email?.split("@")[0] || "My";
	const slug = `ws-${workspaceId.slice(0, 8)}`;
	const now = new Date().toISOString();

	await db.batch([
		db.insert(schema.workspaces).values({
			id: workspaceId,
			name: `${label}'s Workspace`,
			slug,
			createdAt: now,
			updatedAt: now,
		}),
		db.insert(schema.roles).values({
			id: roleId,
			workspaceId,
			name: "super_admin",
			permissions: [...permissions],
			isSystem: true,
			createdAt: now,
			updatedAt: now,
		}),
		db.insert(schema.workspaceMembers).values({
			workspaceId,
			userId: user.id,
			roleId,
		}),
	]);

	return workspaceId;
}

export async function listInvitations(d1: D1Database, workspaceId: string) {
	return createDb(d1)
		.select({
			id: schema.invitations.id,
			workspaceId: schema.invitations.workspaceId,
			email: schema.invitations.email,
			roleId: schema.invitations.roleId,
			expiresAt: schema.invitations.expiresAt,
			acceptedAt: schema.invitations.acceptedAt,
			revokedAt: schema.invitations.revokedAt,
			createdBy: schema.invitations.createdBy,
			createdAt: schema.invitations.createdAt,
		})
		.from(schema.invitations)
		.where(eq(schema.invitations.workspaceId, workspaceId));
}

export async function createInvitation(
	d1: D1Database,
	input: {
		workspaceId: string;
		email: string;
		roleId: string;
		expiresInHours: number;
		createdBy: string;
	},
) {
	const db = createDb(d1);
	const [role] = await db
		.select({ id: schema.roles.id })
		.from(schema.roles)
		.where(
			and(
				eq(schema.roles.id, input.roleId),
				eq(schema.roles.workspaceId, input.workspaceId),
			),
		)
		.limit(1);
	if (!role) return null;

	const id = crypto.randomUUID();
	const token = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
	const now = new Date();
	const expiresAt = new Date(
		now.getTime() + input.expiresInHours * 3600 * 1000,
	).toISOString();
	const email = input.email.toLowerCase();

	await db.insert(schema.invitations).values({
		id,
		workspaceId: input.workspaceId,
		email,
		roleId: input.roleId,
		token,
		expiresAt,
		createdBy: input.createdBy,
		createdAt: now.toISOString(),
	});

	return {
		id,
		workspaceId: input.workspaceId,
		email,
		roleId: input.roleId,
		token,
		expiresAt,
	};
}

export async function revokeInvitation(
	d1: D1Database,
	workspaceId: string,
	id: string,
): Promise<boolean> {
	const db = createDb(d1);
	const [inv] = await db
		.select({ id: schema.invitations.id })
		.from(schema.invitations)
		.where(
			and(
				eq(schema.invitations.id, id),
				eq(schema.invitations.workspaceId, workspaceId),
				isNull(schema.invitations.acceptedAt),
			),
		)
		.limit(1);
	if (!inv) return false;
	await db
		.update(schema.invitations)
		.set({ revokedAt: new Date().toISOString() })
		.where(eq(schema.invitations.id, id));
	return true;
}

export type AcceptInvitationResult =
	| { ok: true; workspaceId: string; roleId: string }
	| { ok: false; status: 400 | 404; message: string };

export async function acceptInvitation(
	d1: D1Database,
	token: string,
	userId: string,
): Promise<AcceptInvitationResult> {
	const db = createDb(d1);
	const [inv] = await db
		.select()
		.from(schema.invitations)
		.where(eq(schema.invitations.token, token))
		.limit(1);
	if (!inv) return { ok: false, status: 404, message: "Invitation not found" };
	if (inv.revokedAt) {
		return { ok: false, status: 400, message: "Invitation has been revoked" };
	}
	if (inv.acceptedAt) {
		return {
			ok: false,
			status: 400,
			message: "Invitation has already been accepted",
		};
	}
	if (new Date(inv.expiresAt).getTime() <= Date.now()) {
		return { ok: false, status: 400, message: "Invitation has expired" };
	}

	const now = new Date().toISOString();
	await db.batch([
		db
			.insert(schema.workspaceMembers)
			.values({
				workspaceId: inv.workspaceId,
				userId,
				roleId: inv.roleId,
			})
			.onConflictDoNothing(),
		db
			.update(schema.invitations)
			.set({ acceptedAt: now })
			.where(eq(schema.invitations.id, inv.id)),
	]);
	return { ok: true, workspaceId: inv.workspaceId, roleId: inv.roleId };
}

export type RemoveMemberResult =
	| { ok: true }
	| { ok: false; status: 400 | 404; message: string };

export async function removeWorkspaceMember(
	d1: D1Database,
	workspaceId: string,
	targetUserId: string,
): Promise<RemoveMemberResult> {
	const db = createDb(d1);
	const members = await db
		.select({
			userId: schema.workspaceMembers.userId,
			roleName: schema.roles.name,
		})
		.from(schema.workspaceMembers)
		.leftJoin(schema.roles, eq(schema.roles.id, schema.workspaceMembers.roleId))
		.where(eq(schema.workspaceMembers.workspaceId, workspaceId));

	const target = members.find((m) => m.userId === targetUserId);
	if (!target) {
		return {
			ok: false,
			status: 404,
			message: "Member not found in this workspace",
		};
	}
	if (target.roleName === "super_admin") {
		const ownerCount = members.filter(
			(m) => m.roleName === "super_admin",
		).length;
		if (ownerCount <= 1) {
			return {
				ok: false,
				status: 400,
				message: "Cannot remove the last workspace owner",
			};
		}
	}

	await db
		.delete(schema.workspaceMembers)
		.where(
			and(
				eq(schema.workspaceMembers.workspaceId, workspaceId),
				eq(schema.workspaceMembers.userId, targetUserId),
			),
		);
	return { ok: true };
}
