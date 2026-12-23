import { and, eq, lt, sql } from "drizzle-orm";
import { createDb, schema } from "./db";
import { runScheduledBackups, safeErrorMessage } from "./lib/backup";
import { IDEMPOTENCY_TTL_MS } from "./middleware/idempotency";
import { expectedCashSql } from "./routes/shifts";

export async function handleScheduled(
	_controller: ScheduledController,
	env: Env & { BACKUP_PASSPHRASE?: string },
	_ctx: ExecutionContext,
): Promise<void> {
	const failures: unknown[] = [];
	const step = async (event: string, fn: () => Promise<unknown>) => {
		try {
			await fn();
		} catch (err) {
			failures.push(err);
			console.error(
				JSON.stringify({
					event: `${event}_failed`,
					message: safeErrorMessage(err),
					timestamp: new Date().toISOString(),
				}),
			);
		}
	};

	// Backup first and isolated: a failing shift/idempotency step must not skip it, and vice versa.
	// Harian selalu, mingguan Minggu, bulanan tanggal 1 (UTC, jam cron 19:00 UTC = 02:00 WIB di wrangler.jsonc).
	// ponytail: belum ada notifikasi (#133); kegagalan = activity log `BACKUP` + cron dilaporkan gagal.
	await step("cron_backup", async () => {
		const { made, failed } = await runScheduledBackups(env);
		console.log(
			JSON.stringify({
				event: "cron_backup",
				kinds: made.map((b) => b.kind),
				keys: made.map((b) => b.key),
				timestamp: new Date().toISOString(),
			}),
		);
		if (failed.length > 0) throw failed[0]?.error;
	});

	await step("cron_auto_close_shifts", () => closeStaleShifts(env));
	await step("cron_cleanup_idempotency_keys", () => cleanupIdempotency(env));

	if (failures.length > 0) {
		throw new Error(
			`cron: ${failures.length} step(s) failed: ${failures.map((e) => safeErrorMessage(e)).join(" | ")}`,
		);
	}
}

// Maintenance over every workspace on purpose (stale shifts and expired keys are global facts); allowlisted in scripts/check-schema-gates.sh.
export async function closeStaleShifts(env: Env) {
	const db = createDb(env.DB);
	// Auto-close shifts that have been open for more than 12 hours
	// Use SQLite datetime('now', '-12 hours') to match shifts.startTime format (YYYY-MM-DD HH:MM:SS)
	const closed = await db
		.update(schema.shifts)
		.set({
			status: "closed",
			expectedCash: expectedCashSql,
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
}

async function cleanupIdempotency(env: Env) {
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
}
