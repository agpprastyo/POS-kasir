import { z } from "zod";

/** Satu baris `GET /workspaces`: workspace yang user ikuti, `role` = nama role user di sana. */
export const workspaceItem = z.object({
	id: z.string(),
	name: z.string(),
	slug: z.string(),
	role: z.string(),
});
export type WorkspaceItem = z.infer<typeof workspaceItem>;

/** Body `POST /workspaces/switch`. */
export const workspaceSwitch = z.object({ workspaceId: z.string().min(1) });
export type WorkspaceSwitch = z.infer<typeof workspaceSwitch>;

/** Header yang menimpa workspace sesi per request (klien native, antrean offline). */
export const WORKSPACE_HEADER = "X-Workspace-Id";

/** `details.code` pada 403 workspace. */
export const workspaceErrorCodes = [
	"WORKSPACE_NOT_MEMBER",
	"WORKSPACE_REQUIRED",
	"NO_WORKSPACE",
] as const;
export type WorkspaceErrorCode = (typeof workspaceErrorCodes)[number];
