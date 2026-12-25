import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Cfg, HttpError } from "../lib/api/http";
import * as outbox from "./outbox";
import { type EnqueueInput, enqueue, list, remove, update } from "./outbox";
import {
	BACKOFF_MS,
	LEASE_MS,
	MAX_ATTEMPTS,
	REQUEST_TIMEOUT_MS,
	syncOutbox,
} from "./sync";

const NOW = Date.now();
const T1 = new Date(NOW - 2 * 3600_000).toISOString();
const T2 = new Date(NOW - 3600_000).toISOString();

const input = (
	createdAtClient: string,
	over: Partial<EnqueueInput> = {},
): EnqueueInput => ({
	localRef: "OFF-0001",
	userId: "u1",
	createdAtClient,
	payload: {
		type: "dine_in",
		items: [{ productId: "p1", quantity: 1 }],
		paymentMethodId: 1,
		cashReceived: 50000,
	},
	snapshot: { items: [], expectedTotal: 40000 },
	...over,
});
const q = async (at: string, over: Partial<EnqueueInput> = {}) =>
	(await enqueue(input(at, over), NOW)).entry;

const httpErr = (status: number, message = "x") =>
	new HttpError(message, { status, data: { message }, headers: {} });
const netErr = () => new HttpError("Network Error");
const ok = (data: unknown) => ({ status: 200, data: { data }, headers: {} });

type Call = { method: string; url: string; key?: string; body?: unknown };
type Hook = (c: Call) => Error | "hang" | undefined;

/**
 * Fake API modelling the server rules the client relies on: idempotency keys
 * (same key + same body = stored reply, other body = 422), `clientOrderId`
 * dedupe, and the pay status guard. `before` fails a call without effect,
 * `after` applies it then loses the response (crash/dropped connection).
 */
function fakeServer(
	opts: { netTotal?: number; before?: Hook; after?: Hook } = {},
) {
	const calls: Call[] = [];
	const orders = new Map<string, Record<string, unknown>>();
	const byClient = new Map<string, string>();
	const keys = new Map<string, { body: string; reply: unknown }>();
	const s = {
		calls,
		orders,
		before: opts.before,
		after: opts.after,
		netTotal: opts.netTotal ?? 40000,
		create: () => calls.filter((c) => c.url === "/orders"),
		pay: () => calls.filter((c) => c.url.endsWith("/pay/manual")),
		expireKeys: () => keys.clear(),
	};
	const apply = (c: Call): unknown => {
		if (c.method === "GET" && c.url === "/payment-methods") return ok([]);
		if (c.method === "GET") {
			const o = orders.get(c.url.split("/")[2]);
			return o ? ok(o) : httpErr(404, "Order not found");
		}
		const body = JSON.stringify(c.body);
		const slot = `${c.url.replace(/\/[^/]+\/pay/, "/:id/pay")}|${c.key}`;
		const prev = c.key ? keys.get(slot) : undefined;
		if (prev)
			return prev.body === body
				? prev.reply
				: httpErr(422, "Idempotency-Key reuse");
		let reply: unknown;
		if (c.url === "/orders") {
			const b = c.body as { clientOrderId: string };
			let id = byClient.get(b.clientOrderId);
			if (!id) {
				id = `srv-${orders.size + 1}`;
				byClient.set(b.clientOrderId, id);
				orders.set(id, {
					id,
					orderNumber: `ORD-${id}`,
					netTotal: s.netTotal,
					status: "open",
				});
			}
			reply = ok(orders.get(id));
		} else {
			const o = orders.get(c.url.split("/")[2]);
			if (!o) return httpErr(404, "Order not found");
			if (o.status !== "open")
				return httpErr(400, `Order cannot be paid in status '${o.status}'`);
			const b = c.body as { paymentMethodId: number; cashReceived: number };
			Object.assign(o, { status: "paid", ...b });
			reply = ok(o);
		}
		keys.set(slot, { body, reply });
		return reply;
	};
	const h = async (method: string, url: string, body?: unknown, cfg?: Cfg) => {
		const c: Call = {
			method,
			url,
			key: cfg?.headers?.["Idempotency-Key"],
			body,
		};
		calls.push(c);
		const pre = s.before?.(c);
		if (pre === "hang") return new Promise(() => {});
		if (pre) throw pre;
		const out = apply(c);
		const post = s.after?.(c);
		if (post) throw post;
		if (out instanceof Error) throw out;
		return out;
	};
	return Object.assign(s, {
		get: (url: string) => h("GET", url) as never,
		post: (url: string, body?: unknown, cfg?: Cfg) =>
			h("POST", url, body, cfg) as never,
	});
}

const run = (http: ReturnType<typeof fakeServer>, now = NOW) =>
	syncOutbox({ userId: "u1", http, now: () => now });

beforeEach(async () => {
	vi.restoreAllMocks();
	for (const e of await list()) await remove(e.clientOrderId);
});

describe("syncOutbox happy path and probe", () => {
	it("creates then pays each entry in createdAtClient order with persisted keys", async () => {
		const b = await q(T2);
		const a = await q(T1);
		const srv = fakeServer();
		expect(await run(srv)).toMatchObject({ synced: 2, conflicts: 0 });
		const posts = srv.calls.filter((c) => c.method === "POST");
		expect(posts.map((c) => c.url)).toEqual([
			"/orders",
			"/orders/srv-1/pay/manual",
			"/orders",
			"/orders/srv-2/pay/manual",
		]);
		expect(posts[0].key).toBe(a.keys.create);
		expect(posts[1].key).toBe(a.keys.pay);
		expect(posts[2].key).toBe(b.keys.create);
		expect(posts[0].body).toMatchObject({
			clientOrderId: a.clientOrderId,
			clientCreatedAt: a.createdAtClient,
		});
		expect(posts[1].body).toEqual({ paymentMethodId: 1, cashReceived: 50000 });
		expect([...srv.orders.values()].map((o) => o.status)).toEqual([
			"paid",
			"paid",
		]);
		expect(await list()).toEqual([]);
	});

	it("network-down probe: no POST, queue intact", async () => {
		await q(T1);
		const srv = fakeServer({ before: () => netErr() });
		expect(await run(srv)).toMatchObject({ stopped: "offline" });
		expect(srv.calls.map((c) => c.method)).toEqual(["GET"]);
		expect(await list()).toHaveLength(1);
	});

	it("captive-portal 200 HTML on the probe counts as offline", async () => {
		await q(T1);
		const srv = fakeServer();
		srv.get = (() =>
			Promise.resolve({ status: 200, data: "<html>", headers: {} })) as never;
		expect(await run(srv)).toMatchObject({ stopped: "offline" });
		expect(srv.create()).toHaveLength(0);
	});

	it("401 on the probe stops before any POST", async () => {
		await q(T1);
		const srv = fakeServer({ before: () => httpErr(401) });
		expect(await run(srv)).toMatchObject({ stopped: "unauthorized" });
		expect(srv.calls).toHaveLength(1);
	});

	it("skips conflict entries and other users' entries", async () => {
		await q(T1, { userId: "u2" });
		const c = await q(T2);
		await update(c.clientOrderId, (e) => ({ ...e, state: "conflict" }));
		const srv = fakeServer();
		expect(await run(srv)).toMatchObject({ synced: 0 });
		expect(srv.calls).toHaveLength(0);
		expect(await list()).toHaveLength(2);
	});
});

describe("force and session re-check", () => {
	it("force ignores backoff, default respects it", async () => {
		const e = await q(T1);
		await update(e.clientOrderId, (x) => ({ ...x, nextAttemptAt: NOW + 6e4 }));
		const srv = fakeServer();
		expect(await run(srv)).toMatchObject({ synced: 0 });
		expect(srv.create()).toHaveLength(0);
		const r = await syncOutbox({
			userId: "u1",
			http: srv,
			now: () => NOW,
			force: true,
		});
		expect(r.synced).toBe(1);
		expect(srv.create()).toHaveLength(1);
	});

	it("force still skips a live lease", async () => {
		const e = await q(T1);
		await update(e.clientOrderId, (x) => ({
			...x,
			state: "syncing",
			leaseUntil: NOW + 6e4,
		}));
		const srv = fakeServer();
		await syncOutbox({ userId: "u1", http: srv, now: () => NOW, force: true });
		expect(srv.calls.filter((c) => c.method === "POST")).toHaveLength(0);
	});

	it("stops before the next entry when the session user changed", async () => {
		await q(T1);
		await q(T2);
		const srv = fakeServer();
		const r = await syncOutbox({
			userId: "u1",
			http: srv,
			now: () => NOW,
			sessionStillValid: async () => false,
		});
		expect(r).toMatchObject({ synced: 1, stopped: "unauthorized" });
		expect(srv.create()).toHaveLength(1);
		expect(await list()).toHaveLength(1);
	});

	it("a failing session check stops as offline and keeps the entry", async () => {
		await q(T1);
		await q(T2);
		const srv = fakeServer();
		const r = await syncOutbox({
			userId: "u1",
			http: srv,
			now: () => NOW,
			sessionStillValid: async () => {
				throw netErr();
			},
		});
		expect(r).toMatchObject({ synced: 1, stopped: "offline" });
		expect(await list()).toHaveLength(1);
	});
});

describe("conflicts", () => {
	it.each([45000, 35000])(
		"server total %i != expected 40000: conflict, never pays, queue continues",
		async (netTotal) => {
			await q(T1);
			await q(T2, { snapshot: { items: [], expectedTotal: netTotal } });
			const srv = fakeServer({ netTotal });
			expect(await run(srv)).toMatchObject({ synced: 1, conflicts: 1 });
			expect(srv.pay()).toHaveLength(1);
			const [left] = await list();
			expect(left).toMatchObject({
				state: "conflict",
				serverOrderId: "srv-1",
				serverNetTotal: netTotal,
			});
			expect(left.conflict?.reason).toBe("price_changed");
		},
	);

	it("final 4xx => conflict and continues; 422 => invalid_data; other 409 is final", async () => {
		await q(T1);
		await q(T2);
		const e3 = await q(new Date(NOW - 1800_000).toISOString());
		let n = 0;
		const srv = fakeServer({
			before: (c) => {
				if (c.url !== "/orders") return;
				n++;
				if (n === 1) return httpErr(422, "bad body");
				if (n === 2) return httpErr(409, "Insufficient stock");
			},
		});
		expect(await run(srv)).toMatchObject({ synced: 1, conflicts: 2 });
		const left = await list();
		expect(left.map((e) => e.conflict?.reason)).toEqual([
			"invalid_data",
			"rejected",
		]);
		expect(left.some((e) => e.clientOrderId === e3.clientOrderId)).toBe(false);
	});

	it("pay 409 SHIFT_REQUIRED => rejected conflict entry kept with the server order, queue continues", async () => {
		// PNTC: SHF-N10
		await q(T1);
		await q(T2);
		const srv = fakeServer({
			before: (c) =>
				c.url === "/orders/srv-1/pay/manual"
					? new HttpError("Open a shift before accepting cash payment", {
							status: 409,
							data: {
								success: false,
								message: "Open a shift before accepting cash payment",
								details: { code: "SHIFT_REQUIRED" },
							},
							headers: {},
						})
					: undefined,
		});
		expect(await run(srv)).toMatchObject({ synced: 1, conflicts: 1 });
		const [left] = await list();
		expect(left).toMatchObject({
			state: "conflict",
			serverOrderId: "srv-1",
			conflict: {
				reason: "rejected",
				detail: "Open a shift before accepting cash payment",
			},
		});
	});

	it("pay 400 'paid' + matching order => done; mismatch => conflict", async () => {
		await q(T1);
		const srv = fakeServer();
		// pay succeeds on the server, reply lost, then keys expire: layer 3 verify.
		srv.after = (c) => (c.url.endsWith("/pay/manual") ? netErr() : undefined);
		await run(srv);
		srv.after = undefined;
		srv.expireKeys();
		expect(await run(srv, NOW + 3000)).toMatchObject({ synced: 1 });
		expect(srv.orders.size).toBe(1);
		expect(srv.pay()).toHaveLength(2);

		await q(T1);
		const other = fakeServer();
		other.after = (c) => (c.url.endsWith("/pay/manual") ? netErr() : undefined);
		await run(other);
		other.after = undefined;
		other.expireKeys();
		[...other.orders.values()][0].cashReceived = 99999;
		expect(await run(other, NOW + 3000)).toMatchObject({ conflicts: 1 });
		expect((await list())[0].conflict?.reason).toBe("pay_mismatch");
	});
});

describe("retry and backoff", () => {
	it("3 sequential requests fit inside one lease", () => {
		expect(REQUEST_TIMEOUT_MS * 3).toBeLessThan(LEASE_MS);
	});

	it("network error follows the backoff schedule, keys unchanged", async () => {
		const e = await q(T1);
		const srv = fakeServer({
			before: (c) => (c.method === "POST" ? netErr() : undefined),
		});
		let t = NOW;
		for (let i = 0; i < BACKOFF_MS.length + 1; i++) {
			const r = await syncOutbox({ userId: "u1", http: srv, now: () => t });
			const cur = (await list())[0];
			expect(r.stopped).toBe("offline");
			expect(cur.state).toBe("pending");
			expect(cur.nextAttemptAt - t).toBe(
				BACKOFF_MS[Math.min(i, BACKOFF_MS.length - 1)],
			);
			expect(cur.keys).toEqual(e.keys);
			expect(r.retryAt).toBe(cur.nextAttemptAt);
			t = cur.nextAttemptAt;
		}
	});

	it("5xx on one entry does not block the next; cap => conflict server_error", async () => {
		await q(T1);
		const ok2 = await q(T2);
		const srv = fakeServer({
			before: (c) =>
				c.url === "/orders" &&
				(c.body as { clientOrderId: string }).clientOrderId !==
					ok2.clientOrderId
					? httpErr(503, "down")
					: undefined,
		});
		let r = await run(srv);
		expect(r).toMatchObject({ synced: 1, conflicts: 0 });
		expect(r.retryAt).toBe(NOW + BACKOFF_MS[0]);
		let t = NOW;
		for (let i = 1; i < MAX_ATTEMPTS; i++) {
			t = (await list())[0].nextAttemptAt;
			r = await syncOutbox({ userId: "u1", http: srv, now: () => t });
		}
		expect(r.conflicts).toBe(1);
		expect((await list())[0]).toMatchObject({
			state: "conflict",
			conflict: { reason: "server_error" },
		});
	});

	it("5xx on pay: entry with serverOrderId is never capped into a conflict", async () => {
		const e = await q(T1);
		const srv = fakeServer({
			before: (c) => (c.url.endsWith("/pay/manual") ? httpErr(503) : undefined),
		});
		let t = NOW;
		for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
			const r = await syncOutbox({ userId: "u1", http: srv, now: () => t });
			expect(r.conflicts).toBe(0);
			t = (await list())[0].nextAttemptAt;
		}
		expect((await list())[0]).toMatchObject({
			state: "pending",
			serverOrderId: "srv-1",
			attempts: MAX_ATTEMPTS + 2,
		});
		expect(srv.create()).toHaveLength(1);
		srv.before = undefined;
		expect(await run(srv, t)).toMatchObject({ synced: 1 });
		expect(srv.pay().at(-1)?.key).toBe(e.keys.pay);
	});

	it.each([408, 429])("%i is retryable", async (status) => {
		await q(T1);
		const srv = fakeServer({
			before: (c) => (c.url === "/orders" ? httpErr(status) : undefined),
		});
		expect(await run(srv)).toMatchObject({ conflicts: 0 });
		expect((await list())[0]).toMatchObject({ state: "pending", attempts: 1 });
	});

	it("409 'Request in progress' retries, then succeeds with the same key and body", async () => {
		const e = await q(T1);
		let first = true;
		const srv = fakeServer({
			before: (c) => {
				if (c.url === "/orders" && first) {
					first = false;
					return httpErr(409, "Request in progress");
				}
			},
		});
		expect(await run(srv)).toMatchObject({ conflicts: 0, synced: 0 });
		expect((await list())[0]).toMatchObject({ state: "pending", attempts: 1 });
		expect(await run(srv, NOW + BACKOFF_MS[0])).toMatchObject({ synced: 1 });
		const [c1, c2] = srv.create();
		expect(c2.key).toBe(e.keys.create);
		expect(c2.body).toEqual(c1.body);
		expect(srv.orders.size).toBe(1);
	});

	it.each([
		["HTML", { status: 200, data: "<html>", headers: {} }],
		["no id", ok({ netTotal: 40000 })],
		["no netTotal", ok({ id: "x" })],
		["fractional netTotal", ok({ id: "x", netTotal: 1.5 })],
	])(
		"malformed create response (%s) is retried, never a conflict",
		async (_n, res) => {
			await q(T1);
			const srv = fakeServer();
			const post = srv.post;
			srv.post = ((url: string, b?: unknown, cfg?: Cfg) =>
				url === "/orders" ? Promise.resolve(res) : post(url, b, cfg)) as never;
			expect(await run(srv)).toMatchObject({ conflicts: 0, synced: 0 });
			const [left] = await list();
			expect(left).toMatchObject({ state: "pending", attempts: 1 });
			expect(left.serverOrderId).toBeUndefined();
		},
	);

	it("2xx pay reply that is not a paid order keeps the entry", async () => {
		await q(T1);
		const srv = fakeServer();
		const post = srv.post;
		srv.post = ((url: string, b?: unknown, cfg?: Cfg) =>
			url.endsWith("/pay/manual")
				? Promise.resolve({ status: 200, data: "<html>", headers: {} })
				: post(url, b, cfg)) as never;
		await run(srv);
		expect((await list())[0]).toMatchObject({
			state: "pending",
			serverOrderId: "srv-1",
		});
	});

	it("a hung request times out, frees the run, later runs work", async () => {
		await q(T1);
		let hang = true;
		const srv = fakeServer({
			before: (c) => (hang && c.url === "/orders" ? "hang" : undefined),
		});
		const r = await syncOutbox({
			userId: "u1",
			http: srv,
			now: () => NOW,
			timeoutMs: 20,
		});
		expect(r).toMatchObject({ stopped: "offline" });
		hang = false;
		expect(await run(srv, NOW + BACKOFF_MS[0])).toMatchObject({ synced: 1 });
	});
});

// PNTC: OFFL-N27
describe("403", () => {
	it("on the probe stops forbidden, queue untouched", async () => {
		await q(T1);
		const srv = fakeServer({ before: () => httpErr(403) });
		expect(await run(srv)).toMatchObject({ stopped: "forbidden" });
		expect(srv.calls).toHaveLength(1);
		expect(await list()).toHaveLength(1);
	});

	it("on create keeps every entry pending, no conflict, stops the run", async () => {
		await q(T1);
		await q(T2);
		const srv = fakeServer({
			before: (c) => (c.url === "/orders" ? httpErr(403) : undefined),
		});
		expect(await run(srv)).toMatchObject({
			stopped: "forbidden",
			synced: 0,
			conflicts: 0,
		});
		expect(srv.create()).toHaveLength(1);
		const all = await list();
		expect(all).toHaveLength(2);
		expect(all.every((e) => e.state === "pending" && !e.conflict)).toBe(true);
	});

	it("on pay keeps serverOrderId and syncs once allowed again", async () => {
		await q(T1);
		let dead = true;
		const srv = fakeServer({
			before: (c) =>
				dead && c.url.endsWith("/pay/manual") ? httpErr(403) : undefined,
		});
		expect(await run(srv)).toMatchObject({ stopped: "forbidden" });
		expect((await list())[0]).toMatchObject({
			state: "pending",
			serverOrderId: "srv-1",
		});
		dead = false;
		expect(await run(srv)).toMatchObject({ synced: 1 });
		expect(srv.create()).toHaveLength(1);
		expect(await list()).toHaveLength(0);
	});
});

describe("401", () => {
	it("on create: queue intact and released", async () => {
		await q(T1);
		await q(T2);
		const srv = fakeServer({
			before: (c) => (c.url === "/orders" ? httpErr(401) : undefined),
		});
		expect(await run(srv)).toMatchObject({
			stopped: "unauthorized",
			synced: 0,
		});
		const all = await list();
		expect(all.every((e) => e.state === "pending" && !e.conflict)).toBe(true);
		expect(all).toHaveLength(2);
	});

	it("on pay keeps serverOrderId and does not recreate", async () => {
		await q(T1);
		let dead = true;
		const srv = fakeServer({
			before: (c) =>
				dead && c.url.endsWith("/pay/manual") ? httpErr(401) : undefined,
		});
		expect(await run(srv)).toMatchObject({ stopped: "unauthorized" });
		expect((await list())[0]).toMatchObject({
			state: "pending",
			serverOrderId: "srv-1",
		});
		dead = false;
		expect(await run(srv)).toMatchObject({ synced: 1 });
		expect(srv.create()).toHaveLength(1);
	});

	it("on the verify GET keeps serverOrderId", async () => {
		await q(T1);
		const srv = fakeServer();
		srv.after = (c) => (c.url.endsWith("/pay/manual") ? netErr() : undefined);
		await run(srv);
		srv.after = undefined;
		srv.expireKeys();
		srv.before = (c) => (c.url === "/orders/srv-1" ? httpErr(401) : undefined);
		expect(await run(srv, NOW + 3000)).toMatchObject({
			stopped: "unauthorized",
		});
		expect((await list())[0]).toMatchObject({
			state: "pending",
			serverOrderId: "srv-1",
		});
		srv.before = undefined;
		expect(await run(srv, NOW + 3000)).toMatchObject({ synced: 1 });
	});
});

describe("crash and replay (server models idempotency)", () => {
	it("crash after create before serverOrderId saved: replay has identical key and body, one order", async () => {
		await q(T1);
		const srv = fakeServer({
			after: (c) => (c.url === "/orders" ? netErr() : undefined),
		});
		await run(srv);
		expect(srv.orders.size).toBe(1);
		expect((await list())[0].serverOrderId).toBeUndefined();
		srv.after = undefined;
		expect(await run(srv, NOW + BACKOFF_MS[0])).toMatchObject({ synced: 1 });
		const [c1, c2] = srv.create();
		expect(c2.key).toBe(c1.key);
		expect(c2.body).toEqual(c1.body);
		expect(srv.orders.size).toBe(1);
		expect([...srv.orders.values()][0].status).toBe("paid");
	});

	it("crash after pay before remove: replay returns the stored pay reply, one payment", async () => {
		await q(T1);
		const srv = fakeServer();
		vi.spyOn(outbox, "remove").mockRejectedValueOnce(new Error("idb gone"));
		await run(srv);
		expect(await list()).toHaveLength(1);
		expect(srv.pay()).toHaveLength(1);
		expect(await run(srv, NOW + BACKOFF_MS[0])).toMatchObject({ synced: 1 });
		expect(srv.create()).toHaveLength(1);
		expect(srv.pay()).toHaveLength(2);
		expect(srv.pay()[1].key).toBe(srv.pay()[0].key);
		expect(await list()).toEqual([]);
	});

	it("remove failure alone leaves the entry for retry, never throws", async () => {
		await q(T1);
		vi.spyOn(outbox, "remove").mockRejectedValue(new Error("idb gone"));
		const r = await run(fakeServer());
		expect(r.synced).toBe(0);
		expect(await list()).toHaveLength(1);
	});

	it("stale lease takeover resumes from serverOrderId without a second create", async () => {
		const e = await q(T1);
		const srv = fakeServer();
		await update(e.clientOrderId, (x) => ({
			...x,
			state: "syncing",
			leaseUntil: NOW - 1,
			serverOrderId: "srv-1",
			serverOrderNumber: "ORD-srv-1",
			serverNetTotal: 40000,
		}));
		srv.orders.set("srv-1", { id: "srv-1", netTotal: 40000, status: "open" });
		expect(await run(srv)).toMatchObject({ synced: 1 });
		expect(srv.create()).toHaveLength(0);
		expect(srv.pay()).toHaveLength(1);
	});

	it("live foreign lease is skipped and surfaces in retryAt", async () => {
		const e = await q(T1);
		await update(e.clientOrderId, (x) => ({
			...x,
			state: "syncing",
			leaseUntil: NOW + LEASE_MS,
		}));
		const srv = fakeServer();
		const r = await run(srv);
		expect(r).toMatchObject({ synced: 0, retryAt: NOW + LEASE_MS });
		expect(srv.calls.filter((c) => c.method === "POST")).toHaveLength(0);
	});

	it("entry removed by another tab mid-create is not counted as synced", async () => {
		const e = await q(T1);
		const srv = fakeServer({
			after: (c) => {
				if (c.url === "/orders") void remove(e.clientOrderId);
				return undefined;
			},
		});
		const r = await run(srv);
		expect(r.synced).toBe(0);
		expect(srv.pay()).toHaveLength(0);
	});
});

describe("concurrency", () => {
	it("concurrent calls in one tab share one run", async () => {
		await q(T1);
		const srv = fakeServer();
		const [r1, r2] = await Promise.all([run(srv), run(srv)]);
		expect(r1).toBe(r2);
		expect(srv.create()).toHaveLength(1);
	});

	it("two tabs (separate module instances) racing on one IDB claim each entry once", async () => {
		await q(T1);
		await q(T2);
		const srv = fakeServer();
		vi.resetModules();
		const tabA = await import("./sync");
		vi.resetModules();
		const tabB = await import("./sync");
		expect(tabA.syncOutbox).not.toBe(tabB.syncOutbox);
		const o = { userId: "u1", http: srv, now: () => NOW };
		const [a, b] = await Promise.all([tabA.syncOutbox(o), tabB.syncOutbox(o)]);
		expect(a.synced + b.synced).toBe(2);
		expect(srv.orders.size).toBe(2);
		expect(srv.create()).toHaveLength(2);
		expect(srv.pay()).toHaveLength(2);
		expect(await list()).toEqual([]);
	});
});
