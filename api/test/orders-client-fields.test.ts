/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "cashier" | "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), 1, ?, ?)",
		)
		.bind(id, role, `${id}@example.com`, role, role, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({
			email: `${id}@example.com`,
			password: "password123",
		}),
	});
	expect(res.status).toBe(200);
	return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

let n = 0;
const stock = async () =>
	(
		await db()
			.prepare("SELECT stock FROM products WHERE id = 'p1'")
			.first<{ stock: number }>()
	)?.stock;
const count = async () =>
	(
		await db()
			.prepare("SELECT count(*) AS c FROM orders")
			.first<{ c: number }>()
	)?.c;

describe("POST /orders clientCreatedAt / clientOrderId", () => {
	let cashier = "";
	let cashier2 = "";
	let mgr = "";
	const post = (body: object, cookie = cashier, key = `k-${++n}`) =>
		SELF.fetch(`${API}/orders`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": key,
				Cookie: cookie,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				items: [{ productId: "p1", quantity: 1 }],
				...body,
			}),
		});
	const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cashier = await seedUser("c1", "cashier");
		cashier2 = await seedUser("c2", "cashier");
		mgr = await seedUser("m1", "manager");
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('p1', 'Kopi', 10000, 4000, 100)",
			)
			.run();
	});

	it("ORD-N20 old client without the fields: 201, columns NULL", async () => {
		const res = await post({});
		expect(res.status).toBe(201);
		const row = await db()
			.prepare(
				"SELECT client_created_at AS t, client_order_id AS i FROM orders WHERE id = ?",
			)
			.bind(((await res.json()) as { data: { id: string } }).data.id)
			.first<{ t: string | null; i: string | null }>();
		expect(row).toEqual({ t: null, i: null });
	});

	it("stores clientCreatedAt and clientOrderId", async () => {
		const at = hoursAgo(3);
		const res = await post({
			clientOrderId: "off-1",
			clientCreatedAt: at.toISOString(),
		});
		expect(res.status).toBe(201);
		const row = await db()
			.prepare(
				"SELECT client_created_at AS t FROM orders WHERE client_order_id = 'off-1'",
			)
			.first<{ t: string }>();
		expect(row?.t).toBe(at.toISOString().slice(0, 19).replace("T", " "));
	});

	it("ORD-P15 same clientOrderId resent: same order, 200, no second order or stock deduction", async () => {
		const first = await post({ clientOrderId: "off-2" });
		expect(first.status).toBe(201);
		const id1 = ((await first.json()) as { data: { id: string } }).data.id;
		const [c0, s0] = [await count(), await stock()];
		// different Idempotency-Key (e.g. original key already expired)
		const again = await post({ clientOrderId: "off-2" });
		expect(again.status).toBe(200);
		const body = (await again.json()) as {
			data: { id: string; items: unknown[] };
		};
		expect(body.data.id).toBe(id1);
		expect(body.data.items).toHaveLength(1);
		expect(await count()).toBe(c0);
		expect(await stock()).toBe(s0);
	});

	it("parallel same clientOrderId creates one order and one deduction", async () => {
		const s0 = await stock();
		const res = await Promise.all([
			post({ clientOrderId: "off-3" }),
			post({ clientOrderId: "off-3" }),
		]);
		expect(res.map((r) => r.status).sort()).toEqual([200, 201]);
		const rows = await db()
			.prepare("SELECT count(*) AS c FROM orders WHERE client_order_id='off-3'")
			.first<{ c: number }>();
		expect(rows?.c).toBe(1);
		expect(await stock()).toBe((s0 ?? 0) - 1);
	});

	it("clientOrderId owned by another user: 409, no leak", async () => {
		expect((await post({ clientOrderId: "off-4" })).status).toBe(201);
		expect((await post({ clientOrderId: "off-4" }, cashier2)).status).toBe(409);
	});

	it("ORD-N20 future clientCreatedAt (> now + 5 min): 400, no order, no stock change", async () => {
		const [c0, s0] = [await count(), await stock()];
		const res = await post({
			clientOrderId: "off-5",
			clientCreatedAt: new Date(Date.now() + 6 * 60_000).toISOString(),
		});
		expect(res.status).toBe(400);
		expect(await count()).toBe(c0);
		expect(await stock()).toBe(s0);
	});

	it("clientCreatedAt within 5 min clock skew: accepted", async () => {
		const res = await post({
			clientCreatedAt: new Date(Date.now() + 2 * 60_000).toISOString(),
		});
		expect(res.status).toBe(201);
	});

	it("ORD-N20 clientCreatedAt older than 24 h: 400", async () => {
		const res = await post({ clientCreatedAt: hoursAgo(25).toISOString() });
		expect(res.status).toBe(400);
	});

	it("invalid clientCreatedAt / empty clientOrderId: 400", async () => {
		expect((await post({ clientCreatedAt: "kemarin" })).status).toBe(400);
		expect((await post({ clientOrderId: "" })).status).toBe(400);
	});

	it("ORD-P15 reports count the order on the day of client_created_at", async () => {
		// sold ~20 h ago, synced now: day attribution must follow client_created_at
		const sold = hoursAgo(20);
		const res = await post({
			clientOrderId: "off-6",
			clientCreatedAt: sold.toISOString(),
		});
		expect(res.status).toBe(201);
		await db()
			.prepare(
				"UPDATE orders SET status='paid', created_at = ? WHERE client_order_id = 'off-6'",
			)
			.bind("2031-06-02 01:00:00") // sync time = Jakarta 2031-06-02 08:00
			.run();
		await db()
			.prepare(
				"UPDATE orders SET client_created_at = '2031-06-01 03:00:00' WHERE client_order_id = 'off-6'",
			)
			.run();
		const summary = async (day: string) =>
			(
				(await (
					await SELF.fetch(
						`${API}/reports/profit-summary?startDate=${day}&endDate=${day}`,
						{ headers: { Cookie: mgr } },
					)
				).json()) as { data: { orderCount: number; totalRevenue: number } }
			).data;
		expect(await summary("2031-06-01")).toMatchObject({
			orderCount: 1,
			totalRevenue: 10000,
		});
		expect(await summary("2031-06-02")).toMatchObject({
			orderCount: 0,
			totalRevenue: 0,
		});
		// cashier list, cashier detail and cancellations follow the same sale day (#422)
		const rows = async (path: string, day: string) =>
			(
				(await (
					await SELF.fetch(
						`${API}/reports/${path}?startDate=${day}&endDate=${day}`,
						{ headers: { Cookie: mgr } },
					)
				).json()) as { data: Array<{ userId: string; orderCount: number }> }
			).data;
		const detail = async (day: string) =>
			(
				(await (
					await SELF.fetch(
						`${API}/reports/cashier-performance/c1?startDate=${day}&endDate=${day}`,
						{ headers: { Cookie: mgr } },
					)
				).json()) as { data: { daily: Array<{ orderCount: number }> } }
			).data.daily.reduce((a, d) => a + d.orderCount, 0);
		expect(await rows("cashier-performance", "2031-06-01")).toMatchObject([
			{ userId: "c1", orderCount: 1 },
		]);
		expect(await rows("cashier-performance", "2031-06-02")).toEqual([]);
		expect(await detail("2031-06-01")).toBe(1);
		expect(await detail("2031-06-02")).toBe(0);
		await db()
			.prepare(
				"UPDATE orders SET status='cancelled' WHERE client_order_id = 'off-6'",
			)
			.run();
		expect(await rows("cancellations", "2031-06-01")).toHaveLength(1);
		expect(await rows("cancellations", "2031-06-02")).toEqual([]);
		// unpaid offline order is not counted
		await db()
			.prepare(
				"UPDATE orders SET status='open' WHERE client_order_id = 'off-6'",
			)
			.run();
		expect((await summary("2031-06-01")).orderCount).toBe(0);
	});
});
