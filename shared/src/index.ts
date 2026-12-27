import { z } from "zod";

/** Envelope respons sukses API: `{ success, message, data }`. */
export type Envelope<T> = {
	success: boolean;
	message: string;
	data: T;
};

/** Envelope respons gagal: `{ success: false, message, details? }`. */
export const errorEnvelope = z.object({
	success: z.literal(false),
	message: z.string(),
	details: z.unknown().optional(),
});

export type ErrorEnvelope = z.infer<typeof errorEnvelope>;

export * from "./activityLogs";
export * from "./backups";
export * from "./categories";
export * from "./customers";
export * from "./orders";
export * from "./paymentMethods";
export * from "./products";
export * from "./promotions";
export * from "./rbac";
export * from "./reports";
export * from "./settings";
export * from "./shifts";
export * from "./users";
export * from "./workspaceBackup";
export * from "./workspaces";
