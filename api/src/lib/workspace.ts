import type { Permission, WorkspaceErrorCode } from "@lokakas/shared";
import { eq } from "drizzle-orm";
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
