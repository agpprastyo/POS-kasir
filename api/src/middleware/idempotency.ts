import { createMiddleware } from "hono/factory";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

const WAIT_MS = 5_000;
const POLL_MS = 100;
// An in_progress row older than this is a crashed request: safe to take over.
const STALE_MS = 60_000;
export const IDEMPOTENCY_TTL_MS = 86_400_000;

type Row = {
	status: "in_progress" | "done";
	response_status: number | null;
	response_body: string | null;
	created_at: number;
	claim_token: string | null;
	request_hash: string | null;
};

async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(text),
	);
	return [...new Uint8Array(digest)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

/**
 * D1 row `(workspace, user, route, key)` is the atomic lock: the first INSERT wins and runs
 * the handler, concurrent duplicates wait for its stored response (or get 409).
 * Every claim carries a random `claim_token`; completion and release only write
 * `WHERE claim_token = ?`, so a request whose claim was taken over cannot
 * overwrite the new owner. The raw body is hashed: same key with another body
 * answers 422. Non-2xx responses release the key for a retry. If the handler
 * succeeded but storing the response fails, the key is kept (in_progress)
 * so a retry cannot create a duplicate before the claim goes stale.
 * Rows older than the TTL are deleted by the daily cron (`src/cron.ts`).
 */
export const requireIdempotency = createMiddleware<AppEnv>(async (c, next) => {
	const key = c.req.header("Idempotency-Key");
	if (!key) {
		return fail(c, "Idempotency-Key header is required", 400);
	}

	const db = c.env.DB;
	const userId = c.get("user").id;
	const workspaceId = c.get("workspaceId");
	if (!workspaceId) throw new Error("workspaceId not set on request context");
	// `/orders` and `/orders/` are the same route
	const route = `${c.req.method}:${c.req.path.replace(/\/+$/, "") || "/"}`;
	const requestHash = await sha256Hex(await c.req.raw.clone().text());
	const token = crypto.randomUUID();
	const deadline = Date.now() + WAIT_MS;

	for (;;) {
		const now = Date.now();
		const claim = await db
			.prepare(
				"INSERT INTO idempotency_keys (workspace_id, user_id, route, key, status, created_at, claim_token, request_hash) VALUES (?, ?, ?, ?, 'in_progress', ?, ?, ?) ON CONFLICT DO NOTHING",
			)
			.bind(workspaceId, userId, route, key, now, token, requestHash)
			.run();
		if (claim.meta.changes === 1) break;

		const row = await db
			.prepare(
				"SELECT status, response_status, response_body, created_at, claim_token, request_hash FROM idempotency_keys WHERE workspace_id = ? AND user_id = ? AND route = ? AND key = ?",
			)
			.bind(workspaceId, userId, route, key)
			.first<Row>();
		if (!row) continue; // released between insert and select

		const maxAge = row.status === "done" ? IDEMPOTENCY_TTL_MS : STALE_MS;
		if (now - row.created_at >= maxAge) {
			// Expired or crashed owner: take over atomically (only one caller matches).
			const takeover = await db
				.prepare(
					"UPDATE idempotency_keys SET status = 'in_progress', response_status = NULL, response_body = NULL, created_at = ?, claim_token = ?, request_hash = ? WHERE workspace_id = ? AND user_id = ? AND route = ? AND key = ? AND created_at = ? AND claim_token IS ?",
				)
				.bind(
					now,
					token,
					requestHash,
					workspaceId,
					userId,
					route,
					key,
					row.created_at,
					row.claim_token,
				)
				.run();
			if (takeover.meta.changes === 1) break;
			continue;
		}

		// Rows from before request_hash existed have none: skip the check.
		if (row.request_hash !== null && row.request_hash !== requestHash) {
			return fail(
				c,
				"Idempotency-Key was already used with a different request",
				422,
			);
		}

		if (row.status === "done") {
			return c.body(
				row.response_body ?? "",
				row.response_status as ContentfulStatusCode,
				{
					"Content-Type": "application/json",
				},
			);
		}

		if (now >= deadline) return fail(c, "Request in progress", 409);
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}

	const release = () =>
		db
			.prepare(
				"DELETE FROM idempotency_keys WHERE workspace_id = ? AND user_id = ? AND route = ? AND key = ? AND claim_token = ?",
			)
			.bind(workspaceId, userId, route, key, token)
			.run();

	try {
		await next();
	} catch (err) {
		await release();
		throw err;
	}

	if (c.res.status < 200 || c.res.status >= 300) {
		await release();
		return;
	}

	// The handler already committed. Never release the key from here on: a failed
	// save must not let a retry run the handler again.
	try {
		const body = await c.res.clone().text();
		const done = await db
			.prepare(
				"UPDATE idempotency_keys SET status = 'done', response_status = ?, response_body = ? WHERE workspace_id = ? AND user_id = ? AND route = ? AND key = ? AND claim_token = ?",
			)
			.bind(c.res.status, body, workspaceId, userId, route, key, token)
			.run();
		if (done.meta.changes !== 1) {
			// Claim was taken over meanwhile: the new owner stores its own result.
			console.warn(
				JSON.stringify({ event: "idempotency_claim_superseded", route, key }),
			);
		}
	} catch (err) {
		console.error(
			JSON.stringify({
				event: "idempotency_store_failed",
				route,
				key,
				error: String(err),
			}),
		);
	}
});
