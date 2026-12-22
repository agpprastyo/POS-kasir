import { workspaceSwitch } from "@pos-kasir/shared";
import { Hono } from "hono";
import * as z from "zod";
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
