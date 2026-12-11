import { z } from "zod";

/** Body `POST /shifts/start`. `password` dikirim web tetapi belum dipakai API. */
export const shiftStart = z
	.object({
		startingCash: z.number().int().nonnegative().default(0),
		password: z.string().optional(),
	})
	.strict();

/** Body `POST /shifts/end`. Tanpa `endingCash`, API memakai `startingCash`. */
export const shiftEnd = z
	.object({
		endingCash: z.number().int().nonnegative().optional(),
		notes: z.string().optional(),
		password: z.string().optional(),
	})
	.strict();

/** Baris shift di respons `GET /shifts/current`, `POST /shifts/start|end` (kolom tabel `shifts`). */
export const shift = z.object({
	id: z.string(),
	userId: z.string(),
	startTime: z.string(),
	endTime: z.string().nullable(),
	startingCash: z.number().int(),
	endingCash: z.number().int().nullable(),
	expectedCash: z.number().int().nullable(),
	status: z.enum(["open", "closed"]),
	notes: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

export type ShiftStart = z.input<typeof shiftStart>;
export type ShiftEnd = z.input<typeof shiftEnd>;
export type Shift = z.infer<typeof shift>;
