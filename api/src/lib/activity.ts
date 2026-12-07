import type { Context } from "hono";
import { createDb, schema } from "../db";
import type { AppEnv } from "../types";

// Values match the web enums (`ActivityLogsGet{Action,Entity}TypeEnum`) so the page filters work.
// CUSTOMER and SETTINGS have no web counterpart yet and only show in the unfiltered list.
export type ActivityAction =
	| "CREATE"
	| "UPDATE"
	| "DELETE"
	| "CANCEL"
	| "PROCESS_PAYMENT"
	| "LOGIN_SUCCESS";
export type ActivityEntity =
	| "PRODUCT"
	| "CATEGORY"
	| "PROMOTION"
	| "ORDER"
	| "USER"
	| "CUSTOMER"
	| "SETTINGS";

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
