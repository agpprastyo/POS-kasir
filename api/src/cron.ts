import { and, eq, lt, sql } from "drizzle-orm";
import { createDb, schema } from "./db";
import { runScheduledBackups } from "./lib/backup";
import { IDEMPOTENCY_TTL_MS } from "./middleware/idempotency";

export async function handleScheduled(
	_controller: ScheduledController,
	env: Env,
	_ctx: ExecutionContext,
): Promise<void> {
	const db = createDb(env.DB);

	// Auto-close shifts that have been open for more than 12 hours
	// Use SQLite datetime('now', '-12 hours') to match shifts.startTime format (YYYY-MM-DD HH:MM:SS)
	const closed = await db
		.update(schema.shifts)
		.set({
			status: "closed",
			endTime: sql`datetime('now')`,
			notes: "Auto-closed by daily cron",
			updatedAt: sql`datetime('now')`,
		})
		.where(
			and(
				eq(schema.shifts.status, "open"),
				lt(schema.shifts.startTime, sql`datetime('now', '-12 hours')`),
			),
		)
		.returning({ id: schema.shifts.id });

	console.log(
		JSON.stringify({
			event: "cron_auto_close_shifts",
			closedCount: closed.length,
			timestamp: new Date().toISOString(),
		}),
	);

	const expired = await env.DB.prepare(
		"DELETE FROM idempotency_keys WHERE created_at < ?",
	)
		.bind(Date.now() - IDEMPOTENCY_TTL_MS)
		.run();

	console.log(
		JSON.stringify({
			event: "cron_cleanup_idempotency_keys",
			deletedCount: expired.meta.changes,
			timestamp: new Date().toISOString(),
		}),
	);

	// Backup terjadwal ke R2: harian selalu, mingguan Minggu, bulanan tanggal 1
	// (UTC, ikut jam cron 03:00 UTC di wrangler.jsonc).
	// ponytail: belum ada sistem notifikasi (#133); gagal hanya dicatat sebagai log error terstruktur.
	try {
		const backups = await runScheduledBackups(env.DB, env.R2);
		console.log(
			JSON.stringify({
				event: "cron_backup",
				kinds: backups.map((b) => b.kind),
				keys: backups.map((b) => b.key),
				timestamp: new Date().toISOString(),
			}),
		);
	} catch (err) {
		const cause = err instanceof Error ? (err.cause ?? err) : err;
		console.error(
			JSON.stringify({
				event: "cron_backup_failed",
				message: (cause instanceof Error ? cause.message : String(cause))
					.split("\nparams:")[0]
					?.slice(0, 300),
				timestamp: new Date().toISOString(),
			}),
		);
	}
}
