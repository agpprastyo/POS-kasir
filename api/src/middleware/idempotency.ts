import { createMiddleware } from "hono/factory";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

const WAIT_MS = 5_000;
const POLL_MS = 100;
// An in_progress row older than this is a crashed request: safe to take over.
const STALE_MS = 60_000;
const TTL_MS = 86_400_000;

type Row = {
	status: "in_progress" | "done";
	response_status: number | null;
	response_body: string | null;
	created_at: number;
};

/**
 * D1 row `(user, route, key)` is the atomic lock: the first INSERT wins and runs
 * the handler, concurrent duplicates wait for its stored response (or get 409).
 * Only 2xx responses are kept; anything else releases the key for a retry.
 */
export const requireIdempotency = createMiddleware<AppEnv>(async (c, next) => {
	const key = c.req.header("Idempotency-Key");
	if (!key) {
		return fail(c, "Idempotency-Key header is required", 400);
	}

	const db = c.env.DB;
	const userId = c.get("user").id;
	const route = `${c.req.method}:${c.req.path}`;
	const deadline = Date.now() + WAIT_MS;

	for (;;) {
		const now = Date.now();
		const claim = await db
			.prepare(
				"INSERT INTO idempotency_keys (user_id, route, key, status, created_at) VALUES (?, ?, ?, 'in_progress', ?) ON CONFLICT DO NOTHING",
			)
			.bind(userId, route, key, now)
			.run();
		if (claim.meta.changes === 1) break;

		const row = await db
			.prepare(
				"SELECT status, response_status, response_body, created_at FROM idempotency_keys WHERE user_id = ? AND route = ? AND key = ?",
			)
			.bind(userId, route, key)
			.first<Row>();
		if (!row) continue; // released between insert and select

		if (row.status === "done" && now - row.created_at < TTL_MS) {
			return c.body(
				row.response_body ?? "",
				row.response_status as ContentfulStatusCode,
				{
					"Content-Type": "application/json",
				},
			);
		}

		const maxAge = row.status === "done" ? TTL_MS : STALE_MS;
		if (now - row.created_at >= maxAge) {
			// Expired or crashed owner: take over atomically (only one caller matches).
			const takeover = await db
				.prepare(
					"UPDATE idempotency_keys SET status = 'in_progress', response_status = NULL, response_body = NULL, created_at = ? WHERE user_id = ? AND route = ? AND key = ? AND created_at = ?",
				)
				.bind(now, userId, route, key, row.created_at)
				.run();
			if (takeover.meta.changes === 1) break;
			continue;
		}

		if (now >= deadline) return fail(c, "Request in progress", 409);
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}

	const release = () =>
		db
			.prepare(
				"DELETE FROM idempotency_keys WHERE user_id = ? AND route = ? AND key = ?",
			)
			.bind(userId, route, key)
			.run();

	try {
		await next();
		if (c.res.status >= 200 && c.res.status < 300) {
			const body = await c.res.clone().text();
			await db
				.prepare(
					"UPDATE idempotency_keys SET status = 'done', response_status = ?, response_body = ? WHERE user_id = ? AND route = ? AND key = ?",
				)
				.bind(c.res.status, body, userId, route, key)
				.run();
		} else {
			await release();
		}
	} catch (err) {
		await release();
		throw err;
	}
});
