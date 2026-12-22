import { z } from "zod";
import { permissions } from "./permissions";

export * from "./permissions";

export const permission = z.enum(permissions);

/** Baris role di respons API (`GET /roles`). */
export const role = z.object({
	id: z.string(),
	name: z.string(),
	permissions: z.array(permission),
	isSystem: z.boolean(),
});

/** Body `POST /roles` (role.manage). */
export const roleCreate = z.object({
	name: z.string().trim().min(1).max(64),
	permissions: z.array(permission),
});

/** Body `PUT /roles/:id` (role.manage): parsial. */
export const roleUpdate = roleCreate.partial();

export type Role = z.infer<typeof role>;
export type RoleCreate = z.infer<typeof roleCreate>;
export type RoleUpdate = z.infer<typeof roleUpdate>;
