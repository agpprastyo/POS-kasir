import { z } from "zod";

/** Envelope respons API: `{ success, message, data }`. */
export const envelope = <T extends z.ZodType>(data: T) =>
	z.object({
		success: z.boolean(),
		message: z.string(),
		data,
	});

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
