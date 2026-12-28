import { workspaceSwitch } from "@lokakas/shared";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { fail, ok } from "../lib/response";
import {
	listMemberships,
	listWorkspaces,
	setActiveWorkspace,
} from "../lib/workspace";
import { requireSession } from "../middleware/auth";
import type { AppEnv } from "../types";

export const workspaceRoutes = new Hono<AppEnv>();

workspaceRoutes.use("*", requireSession);

const inviteSchema = z.object({
	email: z.string().email().max(255),
	roleId: z.string().min(1).max(100),
	expiresInHours: z
		.number()
		.int()
		.min(1)
		.max(24 * 30)
		.optional(),
});

const acceptInviteSchema = z.object({
	token: z.string().min(1).max(256),
});

async function requireWorkspaceOwner(
	d1: D1Database,
	workspaceId: string,
	userId: string,
): Promise<boolean> {
	const memberships = await listMemberships(d1, userId);
	return memberships.some(
		(m) => m.workspaceId === workspaceId && m.roleName === "super_admin",
	);
}

workspaceRoutes.get("/", async (c) => {
	const { userId } = c.get("auth");
	const memberships = await listMemberships(c.env.DB, userId);
	const rows = await listWorkspaces(c.env.DB);
	const role = new Map(memberships.map((m) => [m.workspaceId, m.roleName]));
	return ok(
		c,
		rows.flatMap((w) => {
			const r = role.get(w.id);
			return r ? [{ ...w, role: r }] : [];
		}),
	);
});

workspaceRoutes.post("/switch", async (c) => {
	const parsed = workspaceSwitch.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { userId, sessionId } = c.get("auth");
	const { workspaceId } = parsed.data;

	const memberships = await listMemberships(c.env.DB, userId);
	if (!memberships.some((m) => m.workspaceId === workspaceId)) {
		return fail(c, "Forbidden: not a member of this workspace", 403, {
			code: "WORKSPACE_NOT_MEMBER",
		});
	}
	await setActiveWorkspace(c.env.DB, sessionId, workspaceId);
	return ok(c, { activeWorkspaceId: workspaceId }, "Workspace switched");
});

workspaceRoutes.get("/:workspaceId/invitations", async (c) => {
	const workspaceId = c.req.param("workspaceId");
	const { userId } = c.get("auth");
	if (!(await requireWorkspaceOwner(c.env.DB, workspaceId, userId))) {
		return fail(c, "Forbidden: owner access required", 403);
	}
	const db = createDb(c.env.DB);
	const rows = await db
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
	return ok(c, rows);
});

workspaceRoutes.post("/:workspaceId/invitations", async (c) => {
	const workspaceId = c.req.param("workspaceId");
	const { userId } = c.get("auth");
	if (!(await requireWorkspaceOwner(c.env.DB, workspaceId, userId))) {
		return fail(c, "Forbidden: owner access required", 403);
	}
	const parsed = inviteSchema.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success) {
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	}

	const db = createDb(c.env.DB);
	const [role] = await db
		.select({ id: schema.roles.id })
		.from(schema.roles)
		.where(
			and(
				eq(schema.roles.id, parsed.data.roleId),
				eq(schema.roles.workspaceId, workspaceId),
			),
		)
		.limit(1);
	if (!role) {
		return fail(c, "Role not found in this workspace", 404);
	}

	const id = crypto.randomUUID();
	const token = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
	const hours = parsed.data.expiresInHours ?? 72;
	const now = new Date();
	const expiresAt = new Date(now.getTime() + hours * 3600 * 1000).toISOString();

	await db.insert(schema.invitations).values({
		id,
		workspaceId,
		email: parsed.data.email.toLowerCase(),
		roleId: parsed.data.roleId,
		token,
		expiresAt,
		createdBy: userId,
		createdAt: now.toISOString(),
	});

	return ok(
		c,
		{
			id,
			workspaceId,
			email: parsed.data.email.toLowerCase(),
			roleId: parsed.data.roleId,
			token,
			expiresAt,
		},
		"Invitation created",
		201,
	);
});

workspaceRoutes.delete("/:workspaceId/invitations/:id", async (c) => {
	const workspaceId = c.req.param("workspaceId");
	const id = c.req.param("id");
	const { userId } = c.get("auth");
	if (!(await requireWorkspaceOwner(c.env.DB, workspaceId, userId))) {
		return fail(c, "Forbidden: owner access required", 403);
	}
	const db = createDb(c.env.DB);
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
	if (!inv) {
		return fail(c, "Invitation not found", 404);
	}
	await db
		.update(schema.invitations)
		.set({ revokedAt: new Date().toISOString() })
		.where(eq(schema.invitations.id, id));
	return ok(c, { id }, "Invitation revoked");
});

workspaceRoutes.post("/invitations/accept", async (c) => {
	const parsed = acceptInviteSchema.safeParse(
		await c.req.json().catch(() => null),
	);
	if (!parsed.success) {
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	}
	const { userId } = c.get("auth");
	const db = createDb(c.env.DB);

	const [inv] = await db
		.select()
		.from(schema.invitations)
		.where(eq(schema.invitations.token, parsed.data.token))
		.limit(1);

	if (!inv) {
		return fail(c, "Invitation not found", 404);
	}
	if (inv.revokedAt) {
		return fail(c, "Invitation has been revoked", 400);
	}
	if (inv.acceptedAt) {
		return fail(c, "Invitation has already been accepted", 400);
	}
	if (new Date(inv.expiresAt).getTime() <= Date.now()) {
		return fail(c, "Invitation has expired", 400);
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

	return ok(
		c,
		{ workspaceId: inv.workspaceId, roleId: inv.roleId },
		"Invitation accepted",
	);
});

workspaceRoutes.delete("/:workspaceId/members/:targetUserId", async (c) => {
	const workspaceId = c.req.param("workspaceId");
	const targetUserId = c.req.param("targetUserId");
	const { userId } = c.get("auth");
	if (!(await requireWorkspaceOwner(c.env.DB, workspaceId, userId))) {
		return fail(c, "Forbidden: owner access required", 403);
	}

	const db = createDb(c.env.DB);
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
		return fail(c, "Member not found in this workspace", 404);
	}
	if (target.roleName === "super_admin") {
		const ownerCount = members.filter(
			(m) => m.roleName === "super_admin",
		).length;
		if (ownerCount <= 1) {
			return fail(c, "Cannot remove the last workspace owner", 400);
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
	return ok(c, { userId: targetUserId }, "Member removed");
});
