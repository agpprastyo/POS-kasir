import { workspaceSwitch } from "@lokakas/shared";
import { Hono } from "hono";
import * as z from "zod";
import { fail, ok } from "../lib/response";
import {
	acceptInvitation,
	createInvitation,
	listInvitations,
	listMemberships,
	listWorkspaces,
	removeWorkspaceMember,
	revokeInvitation,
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
	const rows = await listInvitations(c.env.DB, workspaceId);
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

	const created = await createInvitation(c.env.DB, {
		workspaceId,
		email: parsed.data.email,
		roleId: parsed.data.roleId,
		expiresInHours: parsed.data.expiresInHours ?? 72,
		createdBy: userId,
	});
	if (!created) {
		return fail(c, "Role not found in this workspace", 404);
	}

	return ok(c, created, "Invitation created", 201);
});

workspaceRoutes.delete("/:workspaceId/invitations/:id", async (c) => {
	const workspaceId = c.req.param("workspaceId");
	const id = c.req.param("id");
	const { userId } = c.get("auth");
	if (!(await requireWorkspaceOwner(c.env.DB, workspaceId, userId))) {
		return fail(c, "Forbidden: owner access required", 403);
	}
	const revoked = await revokeInvitation(c.env.DB, workspaceId, id);
	if (!revoked) {
		return fail(c, "Invitation not found", 404);
	}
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
	const result = await acceptInvitation(c.env.DB, parsed.data.token, userId);
	if (!result.ok) {
		return fail(c, result.message, result.status);
	}
	return ok(
		c,
		{ workspaceId: result.workspaceId, roleId: result.roleId },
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

	const result = await removeWorkspaceMember(
		c.env.DB,
		workspaceId,
		targetUserId,
	);
	if (!result.ok) {
		return fail(c, result.message, result.status);
	}
	return ok(c, { userId: targetUserId }, "Member removed");
});
