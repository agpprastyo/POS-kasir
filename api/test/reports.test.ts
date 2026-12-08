/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787/api/v1/reports";

async function seedUser(id: string, role: "cashier" | "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, 1, ?, ?)",
		)
		.bind(id, role, `${id}@example.com`, role, now, now)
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

async function seedOrder(
	id: string,
	status: string,
	createdAt: string,
	pm: number | null,
	items: Array<[string, number, number]>,
) {
	const net = items.reduce((a, [, , n]) => a + n, 0);
	await db()
		.prepare(
			"INSERT INTO orders (id, order_number, status, net_total, payment_method_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
		)
		.bind(id, `N-${id}`, status, net, pm, createdAt)
		.run();
	for (const [i, [pid, qty, sub]] of items.entries()) {
		await db()
			.prepare(
				"INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price_at_sale, subtotal, net_subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(`${id}-${i}`, id, pid, `Name ${pid}`, qty, sub / qty, sub, sub)
			.run();
	}
}

type Env2<T> = { success: boolean; data: T };

describe("GET /reports/products and /reports/payment-methods", () => {
	let mgr = "";
	let cashier = "";
	const get = (path: string, cookie = mgr) =>
		SELF.fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr", "manager");
		cashier = await seedUser("csh", "cashier");
		await db()
			.prepare(
				"INSERT INTO payment_methods (id, name) VALUES (1, 'Tunai'), (2, 'QRIS')",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, stock) VALUES ('pA', 'A', 10000, 9), ('pB', 'B', 5000, 9)",
			)
			.run();
		// 2026-03-10 in Jakarta
		await seedOrder("o1", "paid", "2026-03-10 03:00:00", 1, [
			["pA", 2, 20000],
			["pB", 1, 5000],
		]);
		await seedOrder("o2", "paid", "2026-03-10 05:00:00", 2, [["pA", 1, 10000]]);
		// 2026-03-09 23:00 UTC = 2026-03-10 06:00 Jakarta (in range for 03-10)
		await seedOrder("o3", "paid", "2026-03-09 23:00:00", 1, [["pB", 4, 20000]]);
		// 2026-03-09 16:59:59 UTC = 2026-03-09 23:59:59 Jakarta (out of range)
		await seedOrder("o4", "paid", "2026-03-09 16:59:59", 1, [["pA", 9, 90000]]);
		// paid via webhook: no payment method (2026-03-10 08:00 Jakarta)
		await seedOrder("o6", "paid", "2026-03-10 01:00:00", null, [
			["pB", 1, 7000],
		]);
		// exactly 2026-03-11 00:00 Jakarta = 2026-03-10 17:00:00 UTC: excluded from 03-10
		await seedOrder("o7", "paid", "2026-03-10 17:00:00", 1, [["pA", 7, 70000]]);
		// last second of 03-10 Jakarta: included
		await seedOrder("o8", "paid", "2026-03-10 16:59:59", 2, [["pB", 1, 1000]]);
		// cancelled: excluded
		await seedOrder("o5", "cancelled", "2026-03-10 04:00:00", 1, [
			["pA", 5, 50000],
		]);
	});

	it("products: totals per product, paid only, sorted by quantity", async () => {
		const res = await get("/products?startDate=2026-03-10&endDate=2026-03-10");
		expect(res.status).toBe(200);
		const body = (await res.json()) as Env2<{
			products: Array<Record<string, unknown>>;
		}>;
		expect(body.data.products).toEqual([
			{
				productId: "pB",
				productName: "Name pB",
				totalQuantity: 7,
				totalRevenue: 33000,
			},
			{
				productId: "pA",
				productName: "Name pA",
				totalQuantity: 3,
				totalRevenue: 30000,
			},
		]);
	});

	it("products: store timezone Asia/Jakarta bounds the day", async () => {
		const res = await get("/products?startDate=2026-03-09&endDate=2026-03-09");
		const body = (await res.json()) as Env2<{
			products: Array<{ productId: string; totalQuantity: number }>;
		}>;
		expect(body.data.products).toEqual([
			expect.objectContaining({ productId: "pA", totalQuantity: 9 }),
		]);
	});

	it("products: empty range returns empty list", async () => {
		const res = await get("/products?startDate=2030-01-01&endDate=2030-01-02");
		expect(res.status).toBe(200);
		expect(((await res.json()) as Env2<unknown>).data).toEqual({
			products: [],
		});
	});

	it("payment-methods: paid only, NULL method grouped, rows sum to paid total", async () => {
		const res = await get(
			"/payment-methods?startDate=2026-03-10&endDate=2026-03-10",
		);
		expect(res.status).toBe(200);
		const rows = (
			(await res.json()) as Env2<Array<Record<string, number | string | null>>>
		).data;
		expect(rows).toEqual([
			{
				paymentMethodId: 1,
				paymentMethodName: "Tunai",
				orderCount: 2,
				totalSales: 45000,
			},
			{
				paymentMethodId: 2,
				paymentMethodName: "QRIS",
				orderCount: 2,
				totalSales: 11000,
			},
			{
				paymentMethodId: null,
				paymentMethodName: "Tidak tercatat",
				orderCount: 1,
				totalSales: 7000,
			},
		]);
		// o7 (exactly next Jakarta day 00:00) and cancelled o5 excluded
		const paid = await db()
			.prepare(
				"SELECT COUNT(*) AS n, SUM(net_total) AS t FROM orders WHERE status = 'paid' AND created_at >= '2026-03-09 17:00:00' AND created_at < '2026-03-10 17:00:00'",
			)
			.first<{ n: number; t: number }>();
		expect(rows.reduce((a, r) => a + Number(r.orderCount), 0)).toBe(paid?.n);
		expect(rows.reduce((a, r) => a + Number(r.totalSales), 0)).toBe(paid?.t);
	});

	it("range upper bound: order at next Jakarta day 00:00 is excluded, 23:59:59 included", async () => {
		const next = await get(
			"/payment-methods?startDate=2026-03-11&endDate=2026-03-11",
		);
		expect(((await next.json()) as Env2<unknown>).data).toEqual([
			{
				paymentMethodId: 1,
				paymentMethodName: "Tunai",
				orderCount: 1,
				totalSales: 70000,
			},
		]);
		const prod = await get("/products?startDate=2026-03-11&endDate=2026-03-11");
		expect(
			((await prod.json()) as Env2<{ products: unknown[] }>).data.products,
		).toEqual([expect.objectContaining({ productId: "pA", totalQuantity: 7 })]);
	});

	it("payment-methods: empty range returns empty array", async () => {
		const res = await get(
			"/payment-methods?startDate=2030-01-01&endDate=2030-01-02",
		);
		expect(res.status).toBe(200);
		expect(((await res.json()) as Env2<unknown>).data).toEqual([]);
	});

	it.each(["/products", "/payment-methods"])(
		"%s: 400 on invalid dates",
		async (p) => {
			for (const q of [
				"",
				"?startDate=2026-03-10",
				"?startDate=bad&endDate=2026-03-10",
				"?startDate=2026-02-30&endDate=2026-03-10",
				"?startDate=2026-03-11&endDate=2026-03-10",
			]) {
				expect((await get(`${p}${q}`)).status, q).toBe(400);
			}
		},
	);

	it.each(["/products", "/payment-methods"])(
		"%s: cashier 403, anonymous 401",
		async (p) => {
			const q = "?startDate=2026-03-10&endDate=2026-03-10";
			expect((await get(`${p}${q}`, cashier)).status).toBe(403);
			expect((await SELF.fetch(`${BASE}${p}${q}`)).status).toBe(401);
		},
	);
});

describe("GET /reports/cashier-performance and /reports/cancellations", () => {
	let mgr = "";
	let cashier = "";
	const get = (path: string, cookie = mgr) =>
		SELF.fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });
	const order = (
		id: string,
		status: string,
		createdAt: string,
		net: number,
		userId: string | null,
		reasonId: number | null = null,
	) =>
		db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, user_id, cancellation_reason_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(id, `N-${id}`, status, net, userId, reasonId, createdAt)
			.run();

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr2", "manager");
		cashier = await seedUser("csh2", "cashier");
		await db()
			.prepare(
				"INSERT INTO cancellation_reasons (id, reason) VALUES (1, 'Salah pesan'), (2, 'Pelanggan batal')",
			)
			.run();
		// 2026-04-10 in Jakarta
		await order("c1", "paid", "2026-04-10 03:00:00", 20000, "mgr2");
		await order("c2", "paid", "2026-04-10 05:00:00", 10000, "mgr2");
		await order("c3", "paid", "2026-04-10 06:00:00", 5000, "csh2");
		// paid without cashier: must not disappear
		await order("c4", "paid", "2026-04-10 07:00:00", 7000, null);
		// Jakarta day bounds: 04-09 16:59:59 UTC is 04-09 23:59:59 Jakarta; 04-10 17:00:00 UTC is 04-11 00:00 Jakarta
		await order("c5", "paid", "2026-04-09 16:59:59", 90000, "csh2");
		await order("c6", "paid", "2026-04-10 17:00:00", 70000, "csh2");
		await order("c7", "paid", "2026-04-10 16:59:59", 1000, "csh2");
		// cancelled: not counted as sales
		await order("x1", "cancelled", "2026-04-10 04:00:00", 50000, "mgr2", 1);
		await order("x2", "cancelled", "2026-04-10 08:00:00", 1, "csh2", 1);
		await order("x3", "cancelled", "2026-04-10 09:00:00", 1, "csh2", 2);
		await order("x4", "cancelled", "2026-04-10 10:00:00", 1, "csh2", null);
		await order("x5", "cancelled", "2026-04-10 17:00:00", 1, "csh2", 2);
		await order("x6", "cancelled", "2026-04-09 16:59:59", 1, "csh2", 2);
		await order("x7", "paid", "2026-04-10 11:00:00", 1, "csh2");
	});

	it("cashier-performance: per cashier paid only, NULL cashier kept, rows sum to paid total", async () => {
		const res = await get(
			"/cashier-performance?startDate=2026-04-10&endDate=2026-04-10",
		);
		expect(res.status).toBe(200);
		const rows = ((await res.json()) as Env2<Array<Record<string, unknown>>>)
			.data;
		expect(rows).toEqual([
			{ userId: "mgr2", username: "manager", orderCount: 2, totalSales: 30000 },
			{
				userId: null,
				username: "Tidak tercatat",
				orderCount: 1,
				totalSales: 7000,
			},
			{ userId: "csh2", username: "cashier", orderCount: 3, totalSales: 6001 },
		]);
		const paid = await db()
			.prepare(
				"SELECT COUNT(*) AS n, SUM(net_total) AS t FROM orders WHERE status = 'paid' AND created_at >= '2026-04-09 17:00:00' AND created_at < '2026-04-10 17:00:00'",
			)
			.first<{ n: number; t: number }>();
		expect(rows.reduce((a, r) => a + Number(r.orderCount), 0)).toBe(paid?.n);
		expect(rows.reduce((a, r) => a + Number(r.totalSales), 0)).toBe(paid?.t);
	});

	it("cashier-performance: Jakarta day bounds", async () => {
		const res = await get(
			"/cashier-performance?startDate=2026-04-09&endDate=2026-04-09",
		);
		expect(((await res.json()) as Env2<unknown>).data).toEqual([
			{ userId: "csh2", username: "cashier", orderCount: 1, totalSales: 90000 },
		]);
		const next = await get(
			"/cashier-performance?startDate=2026-04-11&endDate=2026-04-11",
		);
		expect(((await next.json()) as Env2<unknown>).data).toEqual([
			{ userId: "csh2", username: "cashier", orderCount: 1, totalSales: 70000 },
		]);
	});

	it("cancellations: count per reason, NULL reason kept, paid excluded", async () => {
		const res = await get(
			"/cancellations?startDate=2026-04-10&endDate=2026-04-10",
		);
		expect(res.status).toBe(200);
		expect(((await res.json()) as Env2<unknown>).data).toEqual([
			{ reasonId: 1, reason: "Salah pesan", cancelledOrders: 2 },
			{ reasonId: null, reason: "Tidak tercatat", cancelledOrders: 1 },
			{ reasonId: 2, reason: "Pelanggan batal", cancelledOrders: 1 },
		]);
	});

	it("cancellations: Jakarta day bounds", async () => {
		const prev = await get(
			"/cancellations?startDate=2026-04-09&endDate=2026-04-09",
		);
		expect(((await prev.json()) as Env2<unknown>).data).toEqual([
			{ reasonId: 2, reason: "Pelanggan batal", cancelledOrders: 1 },
		]);
		const next = await get(
			"/cancellations?startDate=2026-04-11&endDate=2026-04-11",
		);
		expect(((await next.json()) as Env2<unknown>).data).toEqual([
			{ reasonId: 2, reason: "Pelanggan batal", cancelledOrders: 1 },
		]);
	});

	it.each(["/cashier-performance", "/cancellations"])(
		"%s: empty range returns empty array",
		async (p) => {
			const res = await get(`${p}?startDate=2030-01-01&endDate=2030-01-02`);
			expect(res.status).toBe(200);
			expect(((await res.json()) as Env2<unknown>).data).toEqual([]);
		},
	);

	it.each(["/cashier-performance", "/cancellations"])(
		"%s: 400 on invalid dates",
		async (p) => {
			for (const q of [
				"",
				"?startDate=2026-04-10",
				"?startDate=bad&endDate=2026-04-10",
				"?startDate=2026-02-30&endDate=2026-04-10",
				"?startDate=2026-04-11&endDate=2026-04-10",
			]) {
				expect((await get(`${p}${q}`)).status, q).toBe(400);
			}
		},
	);

	it.each(["/cashier-performance", "/cancellations"])(
		"%s: cashier 403, anonymous 401",
		async (p) => {
			const q = "?startDate=2026-04-10&endDate=2026-04-10";
			expect((await get(`${p}${q}`, cashier)).status).toBe(403);
			expect((await SELF.fetch(`${BASE}${p}${q}`)).status).toBe(401);
		},
	);
});
