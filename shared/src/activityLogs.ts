import { z } from "zod";

export const activityAction = z.enum([
	"CREATE",
	"UPDATE",
	"DELETE",
	"CANCEL",
	"DOWNLOAD",
	"PROCESS_PAYMENT",
	"LOGIN_SUCCESS",
	"LOGIN_FAILED",
]);
export type ActivityAction = z.infer<typeof activityAction>;

export const activityEntity = z.enum([
	"PRODUCT",
	"CATEGORY",
	"CANCELLATION_REASON",
	"PROMOTION",
	"ORDER",
	"USER",
	"CUSTOMER",
	"SETTINGS",
	"SHIFT",
	"ROLE",
	"BACKUP",
]);
export type ActivityEntity = z.infer<typeof activityEntity>;

// `createdAt` disimpan 'YYYY-MM-DD HH:MM:SS' (UTC). Tanggal polos = seluruh hari UTC.
const dbTime = (edge: "from" | "to") =>
	z
		.union([z.iso.date(), z.iso.datetime({ offset: true })])
		.transform((v) =>
			v.length === 10
				? `${v} ${edge === "from" ? "00:00:00" : "23:59:59"}`
				: new Date(v).toISOString().slice(0, 19).replace("T", " "),
		);
const label = z.string().regex(/^[A-Z_]{1,32}$/);

/** Query `GET /activity-logs`. Tanpa `page`/`limit`: 100 terbaru. */
export const activityLogsQuery = z
	.object({
		page: z.coerce.number().int().min(1).optional(),
		limit: z.coerce.number().int().min(1).max(100).optional(),
		actionType: label.optional(),
		entityType: label.optional(),
		userId: z.string().min(1).max(64).optional(),
		/** Teks bebas (tanpa huruf besar/kecil) ke entityId, actionType, entityType, details, nama pengguna. */
		search: z.string().trim().max(100).optional(),
		from: dbTime("from").optional(),
		to: dbTime("to").optional(),
	})
	.refine((q) => !q.from || !q.to || q.from <= q.to, {
		message: "from must not be after to",
		path: ["from"],
	});

/** Baris di respons `GET /activity-logs` (tabel `activity_logs` + `userName`). */
export const activityLog = z.object({
	id: z.string(),
	userId: z.string().nullable(),
	userName: z.string().nullable(),
	actionType: z.string(),
	entityType: z.string(),
	entityId: z.string(),
	/** String JSON; null bila kosong. */
	details: z.string().nullable(),
	createdAt: z.string(),
});

/** Respons `GET /activity-logs`: envelope + meta paging di samping `data`. */
export const activityLogsResponse = z.object({
	success: z.literal(true),
	message: z.string(),
	data: z.array(activityLog),
	total: z.number().int(),
	page: z.number().int(),
	limit: z.number().int(),
});

export type ActivityLog = z.infer<typeof activityLog>;
export type ActivityLogsQuery = z.input<typeof activityLogsQuery>;
export type ActivityLogsResponse = z.infer<typeof activityLogsResponse>;
