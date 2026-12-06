import { and, eq, lt } from "drizzle-orm";
import { createDb, schema } from "./db";

export async function handleScheduled(
  _controller: ScheduledController,
  env: Env,
  _ctx: ExecutionContext
): Promise<void> {
  const db = createDb(env.DB);
  const cutoff = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

  // Auto-close shifts that have been open for more than 12 hours
  const closed = await db
    .update(schema.shifts)
    .set({
      status: "closed",
      endTime: new Date().toISOString(),
      notes: "Auto-closed by daily cron",
      updatedAt: new Date().toISOString(),
    })
    .where(and(eq(schema.shifts.status, "open"), lt(schema.shifts.startTime, cutoff)))
    .returning({ id: schema.shifts.id });

  console.log(
    JSON.stringify({
      event: "cron_auto_close_shifts",
      closedCount: closed.length,
      timestamp: new Date().toISOString(),
    })
  );
}
