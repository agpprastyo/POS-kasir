/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { Hono } from "hono";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleScheduled } from "../src/cron";
import { requireIdempotency } from "../src/middleware/idempotency";
import type { AppEnv } from "../src/types";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const testEnv = env as TestEnv;
const db = testEnv.DB;

type Row = {
	status: string;
	response_status: number | null;
	response_body: string | null;
	claim_token: string | null;
	request_hash: string | null;
};

let runs = 0;
let handler: (c: { json: (b: unknown, s?: number) => Response }) => unknown =
	() => ({});

const userStub = {
	id: "u1",
	name: "u1",
	email: "u1@example.com",
	roleId: "role-cashier",
	role: "cashier",
	permissions: [] as never[],
	isSuperAdmin: false,
};

const app = new Hono<AppEnv>({ strict: false });
app.use("*", async (c, next) => {
	c.set("workspaceId", "default");
	c.set("user", {
		id: "u1",
		name: "u1",
		email: "u1@example.com",
		roleId: "role-cashier",
		role: "cashier",
		permissions: [],
		isSuperAdmin: false,
	});
	await next();
});
app.post("/orders", requireIdempotency, async (c) => {
	runs++;
	return (await handler(c)) as Response;
});

const post = (
	path: string,
	key: string,
	body: unknown = { a: 1 },
	e: object = testEnv,
) =>
	app.request(
		path,
		{
			method: "POST",
			headers: { "Idempotency-Key": key, "Content-Type": "application/json" },
			body: JSON.stringify(body),
		},
		e,
	);

const rowOf = (key: string, route = "POST:/orders") =>
	db
		.prepare(
			"SELECT status, response_status, response_body, claim_token, request_hash FROM idempotency_keys WHERE user_id = 'u1' AND route = ? AND key = ?",
		)
		.bind(route, key)
		.first<Row>();

describe("idempotency middleware", () => {
	beforeAll(async () => {
		await applyD1Migrations(db, testEnv.TEST_MIGRATIONS);
	});
	beforeEach(async () => {
		runs = 0;
		handler = (c) => c.json({ ok: true }, 201);
		await db.prepare("DELETE FROM idempotency_keys").run();
	});

	it("stores a claim token and body hash, replays the stored response", async () => {
		const first = await post("/orders", "k-basic");
		expect(first.status).toBe(201);
		const row = await rowOf("k-basic");
		expect(row?.status).toBe("done");
		expect(row?.claim_token).toBeTruthy();
		expect(row?.request_hash).toMatch(/^[0-9a-f]{64}$/);

		const again = await post("/orders", "k-basic");
		expect(again.status).toBe(201);
		expect(await again.json()).toEqual({ ok: true });
		expect(runs).toBe(1);
	});

	// PNTC: AUTH-P49
	it("AUTH-P49 the key is scoped to the workspace: same user and key in another workspace runs again", async () => {
		const wsApp = new Hono<AppEnv>({ strict: false });
		let ws = "default";
		wsApp.use("*", async (c, next) => {
			c.set("workspaceId", ws);
			c.set("user", {
				id: "u1",
				name: "u1",
				email: "u1@example.com",
				roleId: "role-cashier",
				role: "cashier",
				permissions: [],
				isSuperAdmin: false,
			});
			await next();
		});
		wsApp.post("/orders", requireIdempotency, (c) => {
			runs++;
			return c.json({ ws }, 201);
		});
		const send = () =>
			wsApp.request(
				"/orders",
				{
					method: "POST",
					headers: {
						"Idempotency-Key": "k-ws",
						"Content-Type": "application/json",
					},
					body: "{}",
				},
				testEnv,
			);
		await send();
		await send();
		expect(runs).toBe(1);
		ws = "ws-b";
		expect(await (await send()).json()).toEqual({ ws: "ws-b" });
		expect(runs).toBe(2);
		const rows = await db
			.prepare(
				"SELECT workspace_id FROM idempotency_keys WHERE key = 'k-ws' ORDER BY workspace_id",
			)
			.all<{ workspace_id: string }>();
		expect(rows.results.map((r) => r.workspace_id)).toEqual([
			"default",
			"ws-b",
		]);
	});

	// PNTC: AUTH-N86
	it("AUTH-N86 a route without a workspace fails closed instead of claiming a key", async () => {
		const bare = new Hono<AppEnv>({ strict: false });
		bare.use("*", async (c, next) => {
			c.set("user", { ...userStub });
			await next();
		});
		bare.post("/orders", requireIdempotency, (c) => {
			runs++;
			return c.json({});
		});
		const before = runs;
		const res = await bare.request(
			"/orders",
			{
				method: "POST",
				headers: {
					"Idempotency-Key": "k-bare",
					"Content-Type": "application/json",
				},
				body: "{}",
			},
			testEnv,
		);
		expect(res.status).toBe(500);
		expect(runs).toBe(before);
		const n = await db
			.prepare(
				"SELECT COUNT(*) AS n FROM idempotency_keys WHERE key = 'k-bare'",
			)
			.first<{ n: number }>();
		expect(n?.n).toBe(0);
	});

	it("answers 422 when the same key comes with a different body", async () => {
		await post("/orders", "k-hash", { a: 1 });
		const res = await post("/orders", "k-hash", { a: 2 });
		expect(res.status).toBe(422);
		expect(runs).toBe(1);
	});

	it("treats a legacy row without hash or token as a normal replay", async () => {
		await db
			.prepare(
				"INSERT INTO idempotency_keys (user_id, route, key, status, response_status, response_body, created_at) VALUES ('u1', 'POST:/orders', 'k-legacy', 'done', 201, '{\"old\":true}', ?)",
			)
			.bind(Date.now())
			.run();
		const res = await post("/orders", "k-legacy", { anything: 1 });
		expect(res.status).toBe(201);
		expect(await res.json()).toEqual({ old: true });
		expect(runs).toBe(0);
	});

	it("normalizes a trailing slash in the claimed route", async () => {
		await post("/orders", "k-slash");
		const res = await post("/orders/", "k-slash");
		expect(res.status).toBe(201);
		expect(runs).toBe(1);
		expect(await rowOf("k-slash")).not.toBeNull();
		expect(await rowOf("k-slash", "POST:/orders/")).toBeNull();
	});

	it("releases the key on 5xx and on thrown errors, so a retry runs again", async () => {
		handler = (c) => c.json({ error: "boom" }, 500);
		expect((await post("/orders", "k-5xx")).status).toBe(500);
		expect(await rowOf("k-5xx")).toBeNull();

		handler = () => {
			throw new Error("crash");
		};
		expect((await post("/orders", "k-5xx")).status).toBe(500);
		expect(await rowOf("k-5xx")).toBeNull();

		handler = (c) => c.json({ ok: true }, 201);
		expect((await post("/orders", "k-5xx")).status).toBe(201);
		expect(runs).toBe(3);
	});

	it("only one of many parallel requests takes over a stale claim", async () => {
		await db
			.prepare(
				"INSERT INTO idempotency_keys (user_id, route, key, status, created_at, claim_token, request_hash) VALUES ('u1', 'POST:/orders', 'k-race', 'in_progress', ?, 'dead-owner', NULL)",
			)
			.bind(Date.now() - 120_000)
			.run();
		handler = async (c) => {
			await new Promise((r) => setTimeout(r, 200));
			return c.json({ n: runs }, 201);
		};
		const all = await Promise.all(
			Array.from({ length: 6 }, () => post("/orders", "k-race")),
		);
		expect(all.map((r) => r.status)).toEqual(Array(6).fill(201));
		expect(runs).toBe(1);
		const bodies = await Promise.all(all.map((r) => r.text()));
		expect(new Set(bodies).size).toBe(1);
		expect((await rowOf("k-race"))?.claim_token).not.toBe("dead-owner");
	});

	it("rejects completion by a superseded claim (fencing)", async () => {
		handler = async (c) => {
			// Another request takes the key over while this handler is running.
			await db
				.prepare(
					"UPDATE idempotency_keys SET claim_token = 'new-owner' WHERE key = 'k-fence'",
				)
				.run();
			return c.json({ from: "old-owner" }, 201);
		};
		const res = await post("/orders", "k-fence");
		expect(res.status).toBe(201);
		const row = await rowOf("k-fence");
		expect(row?.claim_token).toBe("new-owner");
		expect(row?.status).toBe("in_progress");
		expect(row?.response_body).toBeNull();
	});

	it("a superseded claim cannot release the new owner's key", async () => {
		handler = async (c) => {
			await db
				.prepare(
					"UPDATE idempotency_keys SET claim_token = 'new-owner' WHERE key = 'k-fence-rel'",
				)
				.run();
			return c.json({ error: "boom" }, 500);
		};
		await post("/orders", "k-fence-rel");
		expect((await rowOf("k-fence-rel"))?.claim_token).toBe("new-owner");
	});

	it("keeps the key when saving the response fails after the handler ran", async () => {
		const failingDb = new Proxy(db, {
			get(target, prop) {
				if (prop === "prepare") {
					return (sql: string) => {
						if (sql.includes("SET status = 'done'")) {
							throw new Error("D1 down");
						}
						return target.prepare(sql);
					};
				}
				const v = Reflect.get(target, prop, target);
				return typeof v === "function" ? v.bind(target) : v;
			},
		});
		const res = await post(
			"/orders",
			"k-save",
			{ a: 1 },
			{
				...testEnv,
				DB: failingDb,
			},
		);
		expect(res.status).toBe(201); // client still gets the handler result
		expect((await rowOf("k-save"))?.status).toBe("in_progress");

		// retry with the working DB: key is still claimed, handler does not run again
		const retry = await post("/orders", "k-save");
		expect(retry.status).toBe(409);
		expect(runs).toBe(1);
	}, 15_000);

	it("daily cron deletes rows older than 24h and keeps newer ones", async () => {
		const ins = db.prepare(
			"INSERT INTO idempotency_keys (user_id, route, key, status, created_at) VALUES ('u1', 'POST:/orders', ?, 'done', ?)",
		);
		await ins.bind("old", Date.now() - 86_400_000 - 1000).run();
		await ins.bind("fresh", Date.now() - 3_600_000).run();
		// No BACKUP_PASSPHRASE: the backup step fails closed and the cron run is reported failed,
		// but the cleanup step still ran (steps are isolated).
		await expect(
			handleScheduled(
				{
					scheduledTime: new Date().setUTCHours(19, 0, 0, 0),
				} as ScheduledController,
				testEnv,
				{} as ExecutionContext,
			),
		).rejects.toThrow(/BACKUP_PASSPHRASE/);
		expect(await rowOf("old")).toBeNull();
		expect(await rowOf("fresh")).not.toBeNull();
	});
});
