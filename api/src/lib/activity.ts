import { and, eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { createDb, schema } from "../db";
import type { AppEnv } from "../types";

// Values match the web enums (`ActivityLogs{Action,Entity}TypeEnum`) so the page filters work.
// CUSTOMER, SETTINGS and SHIFT have no web counterpart yet and only show in the unfiltered list.
export const ACTIVITY_ACTIONS = [
	"CREATE",
	"UPDATE",
	"DELETE",
	"CANCEL",
	"PROCESS_PAYMENT",
	"LOGIN_SUCCESS",
	"LOGIN_FAILED",
] as const;
export const ACTIVITY_ENTITIES = [
	"PRODUCT",
	"CATEGORY",
	"PROMOTION",
	"ORDER",
	"USER",
	"CUSTOMER",
	"SETTINGS",
	"SHIFT",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];

/**
 * Records one activity row after the response is sent. Never throws: a failed
 * insert is logged and must not fail or slow the request. `details` must hold
 * only non-sensitive fields (never passwords, tokens or raw request bodies).
 */
export function logActivity(
	c: Context<AppEnv>,
	entry: {
		action: ActivityAction;
		entity: ActivityEntity;
		entityId: string | number;
		details?: Record<string, unknown>;
		/** for requests without a session user yet (login) */
		userId?: string;
	},
): void {
	try {
		const db = createDb(c.env.DB);
		const task = db
			.insert(schema.activityLogs)
			.values({
				id: crypto.randomUUID(),
				userId: entry.userId ?? c.get("user")?.id ?? null,
				actionType: entry.action,
				entityType: entry.entity,
				entityId: String(entry.entityId),
				details: entry.details ? JSON.stringify(entry.details) : null,
			})
			.then(
				() => undefined,
				(err: unknown) => logFailure(err),
			);
		c.executionCtx.waitUntil(task);
	} catch (err) {
		logFailure(err);
	}
}

/**
 * Records one failed login (wrong password and unknown email look identical: same
 * row, `entityId` is a constant). Never stores the email or password; `details`
 * holds the client IP and how many failures that IP had in the last hour (this one
 * included). Runs after the response, never throws, never delays the login.
 */
export function logLoginFailed(c: Context<AppEnv>): void {
	try {
		const ip = c.req.header("CF-Connecting-IP") ?? "local";
		const db = createDb(c.env.DB);
		const task = (async () => {
			const [row] = await db
				.select({ n: sql<number>`count(*)` })
				.from(schema.activityLogs)
				.where(
					and(
						eq(schema.activityLogs.actionType, "LOGIN_FAILED"),
						sql`json_extract(${schema.activityLogs.details}, '$.ip') = ${ip}`,
						sql`${schema.activityLogs.createdAt} >= datetime('now', '-1 hour')`,
					),
				);
			await db.insert(schema.activityLogs).values({
				id: crypto.randomUUID(),
				userId: null,
				actionType: "LOGIN_FAILED",
				entityType: "USER",
				entityId: "login",
				details: JSON.stringify({
					ip,
					failedLastHour: Number(row?.n ?? 0) + 1,
				}),
			});
		})().catch(logFailure);
		c.executionCtx.waitUntil(task);
	} catch (err) {
		logFailure(err);
	}
}

function logFailure(err: unknown) {
	// Drizzle puts the bound params in `message`: log the driver cause instead.
	const cause = err instanceof Error ? (err.cause ?? err) : err;
	console.error(
		JSON.stringify({
			event: "activity_log_failed",
			message: cause instanceof Error ? cause.message : String(cause),
		}),
	);
}
