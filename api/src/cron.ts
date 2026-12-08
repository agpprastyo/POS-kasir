import { and, eq, lt, sql } from "drizzle-orm";
import { createDb, schema } from "./db";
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
}
