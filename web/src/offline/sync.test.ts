import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { type Cfg, HttpError } from "../lib/api/http";
import { type EnqueueInput, enqueue, list, remove, update } from "./outbox";
import { BACKOFF_MS, LEASE_MS, syncOutbox } from "./sync";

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

const httpErr = (status: number, message = "x") =>
	new HttpError(message, { status, data: { message }, headers: {} });
const netErr = () => new HttpError("Network Error");
const ok = (data: unknown) => ({ status: 200, data: { data }, headers: {} });

type Call = { method: string; url: string; key?: string; body?: unknown };
// Fake server: handler per "METHOD url-prefix"; records every call.
function fakeHttp(handler: (c: Call) => unknown) {
	const calls: Call[] = [];
	const h = async (
		method: string,
		url: string,
		body?: unknown,
		cfg?: { headers?: Record<string, string> },
	) => {
		const c = { method, url, key: cfg?.headers?.["Idempotency-Key"], body };
		calls.push(c);
		const out = handler(c);
		if (out instanceof Error) throw out;
		return out ?? ok({});
	};
	return {
		calls,
		get: (url: string) => h("GET", url) as never,
		post: (url: string, body?: unknown, cfg?: Cfg) =>
			h("POST", url, body, cfg) as never,
	};
}

const happy =
	(netTotal = 40000) =>
	(c: Call) => {
		if (c.url === "/orders")
			return ok({
				id: `srv-${(c.body as { clientOrderId: string }).clientOrderId}`,
				orderNumber: "ORD-1",
				netTotal,
			});
		return ok({});
	};

const NOW = Date.parse("2026-12-15T03:00:00Z");
const opts = (http: ReturnType<typeof fakeHttp>, now = NOW) => ({
	userId: "u1",
	http,
	now: () => now,
});

beforeEach(async () => {
	for (const e of await list()) await remove(e.clientOrderId);
});

describe("syncOutbox", () => {
	it("creates then pays each entry in createdAtClient order with persisted keys", async () => {
		const b = (await enqueue(input("2026-12-15T02:00:00.000Z"))).entry;
		const a = (await enqueue(input("2026-12-15T01:00:00.000Z"))).entry;
		const http = fakeHttp(happy());
		const r = await syncOutbox(opts(http));
		expect(r).toMatchObject({ synced: 2, conflicts: 0 });
		const writes = http.calls.filter((c) => c.method === "POST");
		expect(writes.map((c) => c.url)).toEqual([
			"/orders",
			`/orders/srv-${a.clientOrderId}/pay/manual`,
			"/orders",
			`/orders/srv-${b.clientOrderId}/pay/manual`,
		]);
		expect(writes[0].key).toBe(a.keys.create);
		expect(writes[1].key).toBe(a.keys.pay);
		expect(writes[0].body).toMatchObject({
			clientOrderId: a.clientOrderId,
			clientCreatedAt: a.createdAtClient,
		});
		expect(writes[1].body).toEqual({ paymentMethodId: 1, cashReceived: 50000 });
		expect(await list()).toEqual([]);
	});

	it("does nothing and sends no POST when the reachability probe fails", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		const http = fakeHttp(() => netErr());
		expect(await syncOutbox(opts(http))).toMatchObject({ stopped: "offline" });
		expect(http.calls.map((c) => c.method)).toEqual(["GET"]);
		expect(await list()).toHaveLength(1);
	});

	it("price mismatch => conflict, never pays, queue continues", async () => {
		const a = (await enqueue(input("2026-12-15T01:00:00.000Z"))).entry;
		const b = (await enqueue(input("2026-12-15T02:00:00.000Z"))).entry;
		const http = fakeHttp((c) => {
			const id = (c.body as { clientOrderId?: string } | undefined)
				?.clientOrderId;
			return c.url === "/orders"
				? ok({
						id: `srv-${id}`,
						orderNumber: "ORD-1",
						netTotal: id === a.clientOrderId ? 45000 : 40000,
					})
				: ok({});
		});
		expect(await syncOutbox(opts(http))).toMatchObject({
			synced: 1,
			conflicts: 1,
		});
		expect(
			http.calls.some(
				(c) => c.url === `/orders/srv-${a.clientOrderId}/pay/manual`,
			),
		).toBe(false);
		const [left] = await list();
		expect(left).toMatchObject({
			clientOrderId: a.clientOrderId,
			state: "conflict",
			serverOrderId: `srv-${a.clientOrderId}`,
			serverNetTotal: 45000,
		});
		expect(left.conflict?.reason).toBe("price_changed");
		expect(b.clientOrderId).not.toBe(left.clientOrderId);
	});

	it("final 4xx => conflict and continues; 422 => invalid_data", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		await enqueue(input("2026-12-15T02:00:00.000Z"));
		let n = 0;
		const http = fakeHttp((c) => {
			if (c.url !== "/orders") return ok({});
			return ++n === 1
				? httpErr(422, "bad body")
				: ok({ id: "s", orderNumber: "ORD-2", netTotal: 40000 });
		});
		expect(await syncOutbox(opts(http))).toMatchObject({
			synced: 1,
			conflicts: 1,
		});
		const [c] = await list();
		expect(c.conflict).toMatchObject({
			reason: "invalid_data",
			detail: "bad body",
		});
	});

	it("5xx => backoff schedule, keys unchanged, stops run", async () => {
		const e = (await enqueue(input("2026-12-15T01:00:00.000Z"))).entry;
		await enqueue(input("2026-12-15T02:00:00.000Z"));
		const http = fakeHttp((c) =>
			c.url === "/orders" ? httpErr(503, "down") : ok({}),
		);
		let t = NOW;
		for (let i = 0; i < BACKOFF_MS.length + 1; i++) {
			const r = await syncOutbox({ userId: "u1", http, now: () => t });
			const cur = (await list())[0];
			expect(r.stopped).toBe("retry");
			expect(cur.state).toBe("pending");
			expect(cur.nextAttemptAt - t).toBe(
				BACKOFF_MS[Math.min(i, BACKOFF_MS.length - 1)],
			);
			expect(cur.keys).toEqual(e.keys);
			expect((await list())[1].attempts).toBe(0); // run stopped at the failing entry
			t = cur.nextAttemptAt;
		}
		expect((await list())[0].attempts).toBe(BACKOFF_MS.length + 1);
	});

	it("401 stops, queue intact and released", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		await enqueue(input("2026-12-15T02:00:00.000Z"));
		const http = fakeHttp((c) => (c.url === "/orders" ? httpErr(401) : ok({})));
		expect(await syncOutbox(opts(http))).toMatchObject({
			stopped: "unauthorized",
			synced: 0,
		});
		const all = await list();
		expect(all).toHaveLength(2);
		expect(all.every((e) => e.state === "pending" && !e.conflict)).toBe(true);
	});

	it("401 on the probe stops before any POST", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		const http = fakeHttp(() => httpErr(401));
		expect(await syncOutbox(opts(http))).toMatchObject({
			stopped: "unauthorized",
		});
		expect(http.calls).toHaveLength(1);
	});

	it("resumes after create succeeded but pay failed: no second create", async () => {
		const e = (await enqueue(input("2026-12-15T01:00:00.000Z"))).entry;
		let failPay = true;
		const http = fakeHttp((c) => {
			if (c.url === "/orders")
				return ok({ id: "srv1", orderNumber: "ORD-9", netTotal: 40000 });
			if (failPay && c.method === "POST") return netErr();
			return ok({});
		});
		await syncOutbox(opts(http));
		expect(await list()).toMatchObject([
			{
				serverOrderId: "srv1",
				serverOrderNumber: "ORD-9",
				serverNetTotal: 40000,
			},
		]);
		failPay = false;
		await syncOutbox(opts(http, NOW + 3000));
		expect(http.calls.filter((c) => c.url === "/orders")).toHaveLength(1);
		expect(
			http.calls.filter((c) => c.url.endsWith("/pay/manual")).map((c) => c.key),
		).toEqual([e.keys.pay, e.keys.pay]);
		expect(await list()).toEqual([]);
	});

	it("pay 400 'paid' + matching order => done; mismatch => conflict", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		const mk = (cashReceived: number) =>
			fakeHttp((c) => {
				if (c.url === "/orders")
					return ok({ id: "s", orderNumber: "ORD-1", netTotal: 40000 });
				if (c.method === "POST")
					return httpErr(400, "Order cannot be paid in status 'paid'");
				return ok({ status: "paid", paymentMethodId: 1, cashReceived });
			});
		expect(await syncOutbox(opts(mk(50000)))).toMatchObject({ synced: 1 });
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		expect(await syncOutbox(opts(mk(99999)))).toMatchObject({ conflicts: 1 });
		expect((await list())[0].conflict?.reason).toBe("pay_mismatch");
	});

	it("skips conflict entries and other users' entries", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z", { userId: "u2" }));
		const c = (await enqueue(input("2026-12-15T02:00:00.000Z"))).entry;
		await update(c.clientOrderId, (e) => ({ ...e, state: "conflict" }));
		const http = fakeHttp(happy());
		expect(await syncOutbox(opts(http))).toMatchObject({ synced: 0 });
		expect(http.calls).toHaveLength(0);
		expect(await list()).toHaveLength(2);
	});

	it("respects a live lease, takes over a stale one", async () => {
		const e = (await enqueue(input("2026-12-15T01:00:00.000Z"))).entry;
		await update(e.clientOrderId, (x) => ({
			...x,
			state: "syncing",
			leaseUntil: NOW + LEASE_MS,
		}));
		const http = fakeHttp(happy());
		expect(await syncOutbox(opts(http))).toMatchObject({ synced: 0 });
		expect(http.calls.filter((c) => c.method === "POST")).toHaveLength(0);
		expect(await syncOutbox(opts(http, NOW + LEASE_MS + 1))).toMatchObject({
			synced: 1,
		});
	});

	it("concurrent calls share one run", async () => {
		await enqueue(input("2026-12-15T01:00:00.000Z"));
		const http = fakeHttp(happy());
		const [r1, r2] = await Promise.all([
			syncOutbox(opts(http)),
			syncOutbox(opts(http)),
		]);
		expect(r1).toBe(r2);
		expect(http.calls.filter((c) => c.url === "/orders")).toHaveLength(1);
	});
});
