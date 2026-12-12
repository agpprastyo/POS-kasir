import { z } from "zod";

/** Body `POST /shifts/start`. Tanpa `password`: sesi login yang dipakai; field tak dikenal ditolak 400 (`.strict()`). */
export const shiftStart = z
	.object({
		startingCash: z.number().int().nonnegative().default(0),
	})
	.strict();

/** Body `POST /shifts/end`. Tanpa `endingCash`, API memakai `startingCash`. */
export const shiftEnd = z
	.object({
		endingCash: z.number().int().nonnegative().optional(),
		notes: z.string().optional(),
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

/** Body `POST /shifts/cash-transaction`: uang masuk/keluar kas pada shift terbuka milik pengguna. */
export const cashTransactionCreate = z.object({
	shiftId: z.string().min(1),
	amount: z.number().int().positive(),
	type: z.enum(["in", "out"]),
	category: z.string().min(1),
	description: z.string().nullish(),
});

/** Baris di respons `POST /shifts/cash-transaction` (kolom tabel `cash_transactions`). */
export const cashTransaction = z.object({
	id: z.string(),
	shiftId: z.string(),
	userId: z.string(),
	amount: z.number().int(),
	type: z.enum(["in", "out"]),
	category: z.string(),
	description: z.string().nullable(),
	createdAt: z.string(),
});

export type ShiftStart = z.input<typeof shiftStart>;
export type ShiftEnd = z.input<typeof shiftEnd>;
export type Shift = z.infer<typeof shift>;
export type CashTransactionCreate = z.input<typeof cashTransactionCreate>;
export type CashTransaction = z.infer<typeof cashTransaction>;
