import { z } from "zod";

/** Jenis backup terjadwal. Nama dipakai di prefix R2: `backups/<kind>/<YYYY-MM-DD>.sql.gz`. */
export const backupKind = z.enum(["daily", "weekly", "monthly"]);
export type BackupKind = z.infer<typeof backupKind>;

/**
 * Retensi per jenis, disimpan JSON di tabel `settings` key `backup`.
 * `0` = tidak pernah dihapus (tanpa prune). Default: harian 7, mingguan 4, bulanan 12.
 */
export const backupSettings = z.object({
	daily: z.number().int().min(0).max(365).default(7),
	weekly: z.number().int().min(0).max(365).default(4),
	monthly: z.number().int().min(0).max(365).default(12),
});
export type BackupSettings = z.infer<typeof backupSettings>;
export const DEFAULT_BACKUP_SETTINGS: BackupSettings = {
	daily: 7,
	weekly: 4,
	monthly: 12,
};

/** Satu objek backup di R2 (`GET /backups`). */
export const backupInfo = z.object({
	key: z.string(),
	kind: backupKind,
	/** `YYYY-MM-DD` (UTC). */
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	size: z.number().int().nonnegative(),
	uploadedAt: z.string().nullable(),
});
export type BackupInfo = z.infer<typeof backupInfo>;

/** Body `POST /backups/run`; tanpa `kind` = `daily` untuk hari ini. */
export const runBackupBody = z.object({ kind: backupKind.optional() });
export type RunBackupBody = z.infer<typeof runBackupBody>;
