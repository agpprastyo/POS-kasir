/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import {
	cancellationReport,
	cashierDetail,
	cashierPerformance,
	dashboardSummary,
	paymentMethodPerformance,
	product,
	productPerformanceReport,
	productProfitReport,
	profitSummary,
	promotionUsage,
	shiftSummary,
} from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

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

	it("responses match the shared report schemas", async () => {
		const q = "?startDate=2026-03-10&endDate=2026-03-10";
		const json = async (p: string) =>
			((await (await get(p + q)).json()) as Env2<unknown>).data;
		expect(
			productPerformanceReport.parse(await json("/products")).products,
		).toHaveLength(2);
		expect(
			z.array(paymentMethodPerformance).parse(await json("/payment-methods")),
		).not.toHaveLength(0);
		const plain = async (p: string) =>
			((await (await get(p)).json()) as Env2<unknown>).data;
		expect(
			dashboardSummary.parse(await plain("/dashboard-summary")).totalOrders,
		).toBeGreaterThan(0);
		expect(
			z.array(product).parse(await plain("/low-stock?threshold=100")),
		).toHaveLength(2);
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
	let shiftOnly = "";
	let emptyCashier = "";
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

	const rowsOf = async (res: Response) =>
		((await res.json()) as Env2<Array<Record<string, unknown>>>).data;
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr2", "manager");
		cashier = await seedUser("csh2", "cashier");
		shiftOnly = await seedUser("cshshift", "cashier");
		emptyCashier = await seedUser("cshempty", "cashier");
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
		// 2026-04-12 Jakarta: aggregates scenario
		await order("a1", "paid", "2026-04-12 03:00:00", 10000, "csh2");
		await order("a2", "paid", "2026-04-12 04:00:00", 20000, "csh2");
		await order("a3", "cancelled", "2026-04-12 05:00:00", 9999, "csh2");
		await order("a4", "refunded", "2026-04-12 06:00:00", 8888, "csh2");
		await order("a5", "paid", "2026-04-12 07:00:00", 5000, "mgr2");
		await order("a6", "open", "2026-04-12 08:00:00", 7777, "mgr2");
		await db()
			.prepare("UPDATE orders SET discount_amount = 3000 WHERE id = 'a1'")
			.run();
		await db()
			.prepare("UPDATE orders SET discount_amount = 500 WHERE id = 'a3'")
			.run();
		const shift = (
			id: string,
			user: string,
			status: string,
			end: number | null,
			exp: number | null,
		) =>
			db()
				.prepare(
					"INSERT INTO shifts (id, user_id, start_time, ending_cash, expected_cash, status) VALUES (?, ?, '2026-04-12 02:00:00', ?, ?, ?)",
				)
				.bind(id, user, end, exp, status)
				.run();
		await shift("s1", "csh2", "closed", 98000, 100000);
		await shift("s2", "csh2", "closed", 51000, 50000);
		await shift("s3", "csh2", "closed", 0, 1000);
		await shift("s4", "mgr2", "open", null, null);
		// 2026-04-13 Jakarta: 1/3 cancelled for csh2; cshshift has a closed
		// shift but no orders at all (shift-only row, #337)
		await order("r1", "paid", "2026-04-13 03:00:00", 10000, "csh2");
		await order("r2", "paid", "2026-04-13 04:00:00", 20000, "csh2");
		await order("r3", "cancelled", "2026-04-13 05:00:00", 9999, "csh2");
		await order("r4", "paid", "2026-04-13 06:00:00", 5000, "mgr2");
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, start_time, ending_cash, expected_cash, status) VALUES ('s13', 'csh2', '2026-04-13 02:00:00', 49000, 50000, 'closed')",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, start_time, ending_cash, expected_cash, status) VALUES ('s13shift', 'cshshift', '2026-04-13 02:00:00', 4000, 9000, 'closed')",
			)
			.run();
	});

	it("responses match the shared report schemas", async () => {
		const q = "?startDate=2026-04-10&endDate=2026-04-10";
		const json = async (p: string) =>
			((await (await get(p + q)).json()) as Env2<unknown>).data;
		z.array(cashierPerformance).parse(await json("/cashier-performance"));
		z.array(cancellationReport).parse(await json("/cancellations"));
	});

	it("cashier-performance: per cashier paid only, NULL cashier kept, rows sum to paid total", async () => {
		const res = await get(
			"/cashier-performance?startDate=2026-04-10&endDate=2026-04-10",
		);
		expect(res.status).toBe(200);
		const rows = ((await res.json()) as Env2<Array<Record<string, unknown>>>)
			.data;
		expect(rows.map((r) => [r.userId, r.orderCount, r.totalSales])).toEqual([
			["mgr2", 2, 30000],
			[null, 1, 7000],
			["csh2", 3, 6001],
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
		expect(await rowsOf(res)).toMatchObject([
			{ userId: "csh2", orderCount: 1, totalSales: 90000 },
		]);
		const next = await get(
			"/cashier-performance?startDate=2026-04-11&endDate=2026-04-11",
		);
		expect(await rowsOf(next)).toMatchObject([
			{ userId: "csh2", orderCount: 1, totalSales: 70000 },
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

	// PNTC: RPT-P05 ORD-P15 (#422)
	it("cashier-performance and cancellations: offline order on client_created_at day, no client_created_at on created_at day", async () => {
		// offline: sold 05-05 Jakarta, synced 05-06 Jakarta; online: no client_created_at, 05-07
		await order("o1", "paid", "2026-05-05 17:30:00", 4000, "csh2");
		await order("o2", "cancelled", "2026-05-05 17:30:00", 1, "csh2", 1);
		await order("o3", "paid", "2026-05-07 03:00:00", 8000, "csh2");
		await order("o4", "cancelled", "2026-05-07 03:00:00", 1, "csh2", 1);
		await db()
			.prepare(
				"UPDATE orders SET client_created_at = '2026-05-05 03:00:00' WHERE id IN ('o1', 'o2')",
			)
			.run();
		const day = (d: string) => `?startDate=${d}&endDate=${d}`;
		const perf = async (d: string) =>
			(await rowsOf(await get(`/cashier-performance${day(d)}`))).map((r) => [
				r.userId,
				r.orderCount,
				r.totalSales,
				r.cancelledCount,
			]);
		expect(await perf("2026-05-05")).toEqual([["csh2", 1, 4000, 1]]);
		expect(await perf("2026-05-06")).toEqual([]);
		expect(await perf("2026-05-07")).toEqual([["csh2", 1, 8000, 1]]);
		const cancels = async (d: string) =>
			(await rowsOf(await get(`/cancellations${day(d)}`))).map(
				(r) => r.cancelledOrders,
			);
		expect(await cancels("2026-05-05")).toEqual([1]);
		expect(await cancels("2026-05-06")).toEqual([]);
		expect(await cancels("2026-05-07")).toEqual([1]);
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

	it("cancellations: cashier 403, anonymous 401", async () => {
		const q = "?startDate=2026-04-10&endDate=2026-04-10";
		expect((await get(`/cancellations${q}`, cashier)).status).toBe(403);
		expect((await SELF.fetch(`${BASE}/cancellations${q}`)).status).toBe(401);
	});

	it("cashier-performance: anonymous 401", async () => {
		const q = "?startDate=2026-04-10&endDate=2026-04-10";
		expect((await SELF.fetch(`${BASE}/cashier-performance${q}`)).status).toBe(
			401,
		);
	});

	// PNTC: RPT-P05 RPT-N06
	it("cashier-performance: aggregates per cashier (avg, cancel/refund %, discount, cash difference)", async () => {
		const rows = await rowsOf(
			await get("/cashier-performance?startDate=2026-04-12&endDate=2026-04-12"),
		);
		z.array(cashierPerformance).parse(rows);
		expect(rows).toEqual([
			{
				userId: "csh2",
				username: "cashier",
				orderCount: 2,
				totalSales: 30000,
				averageOrderValue: 15000,
				cancelledCount: 1,
				cancelledPercent: 25,
				refundedCount: 1,
				refundedPercent: 25,
				totalDiscount: 3000,
				cashDifference: -2000,
			},
			{
				userId: "mgr2",
				username: "manager",
				orderCount: 1,
				totalSales: 5000,
				averageOrderValue: 5000,
				cancelledCount: 0,
				cancelledPercent: 0,
				refundedCount: 0,
				refundedPercent: 0,
				totalDiscount: 0,
				cashDifference: null,
			},
		]);
	});

	it("cashier-performance: cashier sees only own row, even when asking for another user", async () => {
		const q = "startDate=2026-04-12&endDate=2026-04-12";
		for (const extra of [
			"",
			"&userId=mgr2",
			"&user_id=mgr2",
			"&cashierId=mgr2",
		]) {
			const rows = await rowsOf(
				await get(`/cashier-performance?${q}${extra}`, cashier),
			);
			expect(
				rows.map((r) => r.userId),
				extra,
			).toEqual(["csh2"]);
		}
		const none = await rowsOf(
			await get(
				"/cashier-performance?startDate=2026-04-10&endDate=2026-04-10",
				cashier,
			),
		);
		expect(none.map((r) => r.userId)).toEqual(["csh2"]);
	});

	it("cashier-performance: manager sees all cashiers", async () => {
		const rows = await rowsOf(
			await get("/cashier-performance?startDate=2026-04-12&endDate=2026-04-12"),
		);
		expect(rows.map((r) => r.userId).sort()).toEqual(["csh2", "mgr2"]);
	});

	// PNTC: RPT-P05 RPT-N06 (#337)
	it("cashier-performance: cancelledPercent rounds 1/3 to 33.3, shift-only cashier gets zero-order row", async () => {
		const rows = await rowsOf(
			await get("/cashier-performance?startDate=2026-04-13&endDate=2026-04-13"),
		);
		z.array(cashierPerformance).parse(rows);
		expect(rows).toEqual([
			{
				userId: "csh2",
				username: "cashier",
				orderCount: 2,
				totalSales: 30000,
				averageOrderValue: 15000,
				cancelledCount: 1,
				cancelledPercent: 33.3,
				refundedCount: 0,
				refundedPercent: 0,
				totalDiscount: 0,
				cashDifference: -1000,
			},
			{
				userId: "mgr2",
				username: "manager",
				orderCount: 1,
				totalSales: 5000,
				averageOrderValue: 5000,
				cancelledCount: 0,
				cancelledPercent: 0,
				refundedCount: 0,
				refundedPercent: 0,
				totalDiscount: 0,
				cashDifference: null,
			},
			{
				userId: "cshshift",
				username: "cashier",
				orderCount: 0,
				totalSales: 0,
				averageOrderValue: 0,
				cancelledCount: 0,
				cancelledPercent: 0,
				refundedCount: 0,
				refundedPercent: 0,
				totalDiscount: 0,
				cashDifference: -5000,
			},
		]);
	});

	it("cashier-performance: shift scope stays own-only, cashier without data gets []", async () => {
		const q = "?startDate=2026-04-13&endDate=2026-04-13";
		// Dropping the shift-side ownOnly filter must fail here: cshshift's
		// shift-only row (and its -5000 cashDifference) would leak into csh2's view.
		const own = await rowsOf(await get(`/cashier-performance${q}`, cashier));
		expect(own.map((r) => [r.userId, r.cashDifference])).toEqual([
			["csh2", -1000],
		]);
		// Shift-only cashier sees only their own zero-order row; dropping the
		// shift filter would append csh2's row (csh2 has orders, filtered above).
		expect(
			await rowsOf(await get(`/cashier-performance${q}`, shiftOnly)),
		).toEqual([
			expect.objectContaining({
				userId: "cshshift",
				orderCount: 0,
				cashDifference: -5000,
			}),
		]);
		// No finalized orders and no closed shifts in range -> []
		expect(
			await rowsOf(await get(`/cashier-performance${q}`, emptyCashier)),
		).toEqual([]);
	});

	// Sibling routes without a cashier-403 test elsewhere in this file
	// (/products, /payment-methods, /cancellations, /profit-* and /promotions /
	// /shift-summary each have one above); together every sibling asserts 403.
	// Kept short: the file shares the 120/min test rate-limit bucket (#337).
	it("cashier-performance: sibling /reports/* routes stay 403 for cashier", async () => {
		const q = "?startDate=2026-04-13&endDate=2026-04-13";
		for (const p of ["/dashboard-summary", "/low-stock", "/sales"]) {
			expect((await get(`${p}${q}`, cashier)).status, p).toBe(403);
		}
	});

	// PNTC: RPT-P07 RPT-N07 (#259)
	it("cashier detail: daily trend, busiest hours, shifts for one cashier", async () => {
		const res = await get(
			"/cashier-performance/csh2?startDate=2026-04-11&endDate=2026-04-13",
		);
		expect(res.status).toBe(200);
		const data = cashierDetail.parse(
			((await res.json()) as Env2<unknown>).data,
		);
		expect(data.userId).toBe("csh2");
		expect(data.username).toBe("cashier");
		// dense per Jakarta day; cancelled/refunded excluded. 04-11 = c6 (00:00 Jakarta)
		expect(data.daily).toEqual([
			{ date: "2026-04-11", orderCount: 1, totalSales: 70000 },
			{ date: "2026-04-12", orderCount: 2, totalSales: 30000 },
			{ date: "2026-04-13", orderCount: 2, totalSales: 30000 },
		]);
		// a1/r1 at 10:00 Jakarta, a2/r2 at 11:00; cancelled a3 (12:00) excluded
		expect(data.hourly).toHaveLength(24);
		expect(data.hourly[0]).toEqual({
			hour: 0,
			orderCount: 1,
			totalSales: 70000,
		});
		expect(data.hourly[10]).toEqual({
			hour: 10,
			orderCount: 2,
			totalSales: 20000,
		});
		expect(data.hourly[11]).toEqual({
			hour: 11,
			orderCount: 2,
			totalSales: 40000,
		});
		expect(data.hourly.reduce((a, r) => a + r.orderCount, 0)).toBe(5);
		// s13 (04-13) newest first, then the three 04-12 shifts
		expect(data.shifts.map((s) => s.shiftId)).toEqual([
			"s13",
			"s1",
			"s2",
			"s3",
		]);
		expect(data.shifts.map((s) => s.cashDifference)).toEqual([
			-1000, -2000, 1000, -1000,
		]);
		expect(data.shifts.every((s) => s.status === "closed")).toBe(true);
	});

	it("cashier detail: cashier sees only themselves, manager unknown cashier 404, anonymous 401", async () => {
		const q = "?startDate=2026-04-12&endDate=2026-04-12";
		expect((await get(`/cashier-performance/csh2${q}`, cashier)).status).toBe(
			200,
		);
		expect((await get(`/cashier-performance/mgr2${q}`, cashier)).status).toBe(
			403,
		);
		// a nonexistent id is still another cashier to a cashier: 403, no existence leak
		expect((await get(`/cashier-performance/nope${q}`, cashier)).status).toBe(
			403,
		);
		expect((await get(`/cashier-performance/nope${q}`)).status).toBe(404);
		expect(
			(await SELF.fetch(`${BASE}/cashier-performance/csh2${q}`)).status,
		).toBe(401);
		expect(
			(await get("/cashier-performance/csh2?startDate=bad&endDate=2026-04-12"))
				.status,
		).toBe(400);
	});

	// PNTC: RPT-P08 RPT-N08 (#415)
	it("detail and profit-summary: 366-day range 200, over the cap 400 for admin and cashier", async () => {
		const ok = "?startDate=2025-04-12&endDate=2026-04-12";
		const over = "?startDate=2025-04-11&endDate=2026-04-12";
		for (const [p, c] of [
			["/profit-summary", mgr],
			["/cashier-performance/csh2", mgr],
			["/cashier-performance/csh2", cashier],
		] as const) {
			expect((await get(`${p}${ok}`, c)).status, p).toBe(200);
			expect((await get(`${p}${over}`, c)).status, p).toBe(400);
		}
		const res = await get(
			"/cashier-performance/csh2?startDate=1970-01-01&endDate=9999-12-31",
			cashier,
		);
		expect(res.status).toBe(400);
		expect(await res.text()).toContain("at most 366 days");
	});

	it("cashierPerformance schema: money is int, percents within 0-100 (#337)", () => {
		const base = {
			userId: "u1",
			username: "cashier",
			orderCount: 3,
			totalSales: 30000,
			averageOrderValue: 10000,
			cancelledCount: 1,
			cancelledPercent: 33.3,
			refundedCount: 0,
			refundedPercent: 0,
			totalDiscount: 0,
			cashDifference: -1000,
		};
		expect(cashierPerformance.safeParse(base).success).toBe(true);
		for (const patch of [
			{ totalSales: 1.5 },
			{ averageOrderValue: 1.5 },
			{ totalDiscount: 0.5 },
			{ cashDifference: 0.5 },
			{ cancelledPercent: 100.1 },
			{ cancelledPercent: -0.1 },
			{ refundedPercent: 101 },
		]) {
			expect(
				cashierPerformance.safeParse({ ...base, ...patch }).success,
				JSON.stringify(patch),
			).toBe(false);
		}
	});
});

describe("GET /reports/profit-summary and /reports/profit-products", () => {
	let mgr = "";
	let cashier = "";
	const get = (path: string, cookie = mgr) =>
		SELF.fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });
	// items: [productId, qty, net subtotal, cost per unit]
	const sale = async (
		id: string,
		status: string,
		createdAt: string,
		items: Array<[string, number, number, number]>,
	) => {
		const net = items.reduce((a, [, , n]) => a + n, 0);
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, created_at) VALUES (?, ?, ?, ?, ?)",
			)
			.bind(id, `N-${id}`, status, net, createdAt)
			.run();
		for (const [i, [pid, qty, sub, cost]] of items.entries()) {
			await db()
				.prepare(
					"INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price_at_sale, cost_price_at_sale, subtotal, net_subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(
					`${id}-${i}`,
					id,
					pid,
					`Name ${pid}`,
					qty,
					sub / qty,
					cost,
					sub,
					sub,
				)
				.run();
		}
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr3", "manager");
		cashier = await seedUser("csh3", "cashier");
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, stock) VALUES ('pA', 'A', 10000, 9), ('pB', 'B', 5000, 9), ('pC', 'C', 1000, 9)",
			)
			.run();
		// 2026-05-10 in Jakarta
		await sale("p1", "paid", "2026-05-10 03:00:00", [
			["pA", 2, 20000, 6000],
			["pB", 1, 5000, 2000],
		]);
		await sale("p2", "paid", "2026-05-10 05:00:00", [["pA", 1, 10000, 6000]]);
		// no cost recorded (cost 0): profit = revenue
		await sale("p3", "paid", "2026-05-10 06:00:00", [["pC", 3, 3000, 0]]);
		// paid order without items: still counted as an order
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, created_at) VALUES ('p4', 'N-p4', 'paid', 4000, '2026-05-10 07:00:00')",
			)
			.run();
		// Jakarta bounds: 05-09 16:59:59 UTC out, 05-10 16:59:59 UTC in, 05-10 17:00:00 UTC out
		await sale("p5", "paid", "2026-05-09 16:59:59", [["pA", 1, 10000, 6000]]);
		await sale("p6", "paid", "2026-05-10 16:59:59", [["pB", 1, 5000, 2000]]);
		await sale("p7", "paid", "2026-05-10 17:00:00", [["pB", 1, 5000, 2000]]);
		// cancelled: excluded
		await sale("x1", "cancelled", "2026-05-10 04:00:00", [
			["pA", 5, 50000, 6000],
		]);
	});

	it("responses match the shared report schemas", async () => {
		const q = "?startDate=2026-05-10&endDate=2026-05-10";
		const json = async (p: string) =>
			((await (await get(p + q)).json()) as Env2<unknown>).data;
		expect(
			profitSummary.parse(await json("/profit-summary")).series,
		).toHaveLength(1);
		expect(
			productProfitReport.parse(await json("/profit-products")).products.length,
		).toBeGreaterThan(0);
	});

	it("profit-summary: revenue, cogs, gross profit, order count (paid only)", async () => {
		const res = await get(
			"/profit-summary?startDate=2026-05-10&endDate=2026-05-10",
		);
		expect(res.status).toBe(200);
		// orders p1,p2,p3,p4,p6; cogs 12000+2000+6000+0+0+2000
		expect((await res.json()) as Env2<unknown>).toMatchObject({
			data: {
				orderCount: 5,
				totalRevenue: 47000,
				totalCogs: 22000,
				grossProfit: 25000,
				series: [
					{
						date: "2026-05-10",
						orderCount: 5,
						totalRevenue: 47000,
						totalCogs: 22000,
						grossProfit: 25000,
					},
				],
			},
		});
	});

	it("profit-summary: one series row per Jakarta day (empty = 0), sums equal totals", async () => {
		const res = await get(
			"/profit-summary?startDate=2026-05-08&endDate=2026-05-12",
		);
		const { data } = (await res.json()) as Env2<{
			orderCount: number;
			totalRevenue: number;
			totalCogs: number;
			grossProfit: number;
			series: Array<{
				date: string;
				orderCount: number;
				totalRevenue: number;
				totalCogs: number;
				grossProfit: number;
			}>;
		}>;
		expect(data.series.map((r) => r.date)).toEqual([
			"2026-05-08",
			"2026-05-09",
			"2026-05-10",
			"2026-05-11",
			"2026-05-12",
		]);
		// 05-09 = p5 only (23:59:59 Jakarta), 05-11 = p7 only (00:00:00 Jakarta), p6 stays on 05-10
		expect(data.series.map((r) => r.totalRevenue)).toEqual([
			0, 10000, 47000, 5000, 0,
		]);
		expect(data.series[0]).toEqual({
			date: "2026-05-08",
			orderCount: 0,
			totalRevenue: 0,
			totalCogs: 0,
			grossProfit: 0,
		});
		for (const k of [
			"orderCount",
			"totalRevenue",
			"totalCogs",
			"grossProfit",
		] as const)
			expect(
				data.series.reduce((a, r) => a + r[k], 0),
				k,
			).toBe(data[k]);
	});

	it("profit-summary: Jakarta day bounds", async () => {
		for (const [d, rev] of [
			["2026-05-09", 10000],
			["2026-05-11", 5000],
		] as const) {
			const res = await get(`/profit-summary?startDate=${d}&endDate=${d}`);
			const { data } = (await res.json()) as Env2<{
				orderCount: number;
				totalRevenue: number;
				grossProfit: number;
			}>;
			expect(data.orderCount, d).toBe(1);
			expect(data.totalRevenue, d).toBe(rev);
			expect(data.grossProfit, d).toBe(rev - (rev === 10000 ? 6000 : 2000));
		}
	});

	it("profit-products: per product profit incl. product without cost", async () => {
		const res = await get(
			"/profit-products?startDate=2026-05-10&endDate=2026-05-10",
		);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as Env2<{
			products: Array<Record<string, unknown>>;
		}>;
		expect(data.products).toEqual([
			{
				productId: "pA",
				productName: "Name pA",
				totalSold: 3,
				totalRevenue: 30000,
				totalCogs: 18000,
				grossProfit: 12000,
			},
			{
				productId: "pB",
				productName: "Name pB",
				totalSold: 2,
				totalRevenue: 10000,
				totalCogs: 4000,
				grossProfit: 6000,
			},
			// cost 0: profit equals revenue
			{
				productId: "pC",
				productName: "Name pC",
				totalSold: 3,
				totalRevenue: 3000,
				totalCogs: 0,
				grossProfit: 3000,
			},
		]);
	});

	it("profit-products: rows reconcile with summary (items-bearing orders)", async () => {
		const q = "?startDate=2026-05-10&endDate=2026-05-10";
		const s = (
			(await (await get(`/profit-summary${q}`)).json()) as Env2<{
				totalRevenue: number;
				totalCogs: number;
			}>
		).data;
		const p = (
			(await (await get(`/profit-products${q}`)).json()) as Env2<{
				products: Array<{ totalRevenue: number; totalCogs: number }>;
			}>
		).data.products;
		// order p4 has no items (4000 revenue only in summary)
		expect(p.reduce((a, r) => a + r.totalRevenue, 0)).toBe(
			s.totalRevenue - 4000,
		);
		expect(p.reduce((a, r) => a + r.totalCogs, 0)).toBe(s.totalCogs);
	});

	it("empty range: zeros and empty products", async () => {
		const q = "?startDate=2030-01-01&endDate=2030-01-02";
		expect(
			((await (await get(`/profit-summary${q}`)).json()) as Env2<unknown>).data,
		).toEqual({
			orderCount: 0,
			totalRevenue: 0,
			totalCogs: 0,
			grossProfit: 0,
			series: [
				{
					date: "2030-01-01",
					orderCount: 0,
					totalRevenue: 0,
					totalCogs: 0,
					grossProfit: 0,
				},
				{
					date: "2030-01-02",
					orderCount: 0,
					totalRevenue: 0,
					totalCogs: 0,
					grossProfit: 0,
				},
			],
		});
		expect(
			((await (await get(`/profit-products${q}`)).json()) as Env2<unknown>)
				.data,
		).toEqual({
			products: [],
		});
	});

	it.each(["/profit-summary", "/profit-products"])(
		"%s: 400 on invalid dates",
		async (p) => {
			for (const q of [
				"",
				"?startDate=2026-05-10",
				"?startDate=bad&endDate=2026-05-10",
				"?startDate=2026-02-30&endDate=2026-05-10",
				"?startDate=2026-05-11&endDate=2026-05-10",
			]) {
				expect((await get(`${p}${q}`)).status, q).toBe(400);
			}
		},
	);

	it.each(["/profit-summary", "/profit-products"])(
		"%s: cashier 403, anonymous 401",
		async (p) => {
			const q = "?startDate=2026-05-10&endDate=2026-05-10";
			expect((await get(`${p}${q}`, cashier)).status).toBe(403);
			expect((await SELF.fetch(`${BASE}${p}${q}`)).status).toBe(401);
		},
	);
});

describe("GET /reports/promotions and /reports/shift-summary", () => {
	let mgr = "";
	let cashier = "";
	const get = (path: string, cookie = mgr) =>
		SELF.fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });
	const Q = "?startDate=2026-05-10&endDate=2026-05-10";
	const order = (
		id: string,
		status: string,
		createdAt: string,
		net: number,
		discount: number,
		promo: string | null,
		shift: string | null,
	) =>
		db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, discount_amount, applied_promotion_id, shift_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(id, `N-${id}`, status, net, discount, promo, shift, createdAt)
			.run();
	const shift = (
		id: string,
		userId: string | null,
		startTime: string,
		endTime: string | null,
		cash: number,
		endingCash: number | null,
		expected: number | null,
	) =>
		db()
			.prepare(
				"INSERT INTO shifts (id, user_id, start_time, end_time, starting_cash, ending_cash, expected_cash, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(
				id,
				userId,
				startTime,
				endTime,
				cash,
				endingCash,
				expected,
				endTime ? "closed" : "open",
			)
			.run();

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr4", "manager");
		cashier = await seedUser("csh4", "cashier");
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value) VALUES ('pr1', 'Diskon 10%', 'percentage', 10), ('pr2', 'Potongan 5rb', 'fixed', 5000)",
			)
			.run();
		// shifts: s1 closed with difference, s2 open (NULL cash fields), s3 outside the day
		await shift(
			"s1",
			"mgr4",
			"2026-05-10 01:00:00",
			"2026-05-10 09:00:00",
			100000,
			250000,
			240000,
		);
		await shift("s2", "csh4", "2026-05-10 10:00:00", null, 50000, null, null);
		await shift("s3", "csh4", "2026-05-10 17:00:00", null, 1, null, null);
		// 2026-05-10 in Jakarta; pr1 used twice, pr2 once, one order with no promo
		await order("o1", "paid", "2026-05-10 03:00:00", 9000, 1000, "pr1", "s1");
		await order("o2", "paid", "2026-05-10 04:00:00", 18000, 2000, "pr1", "s1");
		await order("o3", "paid", "2026-05-10 05:00:00", 5000, 5000, "pr2", "s2");
		await order("o4", "paid", "2026-05-10 06:00:00", 7000, 0, null, "s2");
		// NULL shift: paid order not tied to any shift
		await order("o5", "paid", "2026-05-10 07:00:00", 3000, 0, null, null);
		// excluded: cancelled, Jakarta bounds
		await order(
			"x1",
			"cancelled",
			"2026-05-10 04:00:00",
			9000,
			1000,
			"pr1",
			"s1",
		);
		await order("b1", "paid", "2026-05-09 16:59:59", 9000, 1000, "pr1", null);
		await order("b2", "paid", "2026-05-10 17:00:00", 9000, 1000, "pr1", null);
	});

	it("responses match the shared report schemas", async () => {
		const json = async (p: string) =>
			((await (await get(p + Q)).json()) as Env2<unknown>).data;
		expect(
			z.array(promotionUsage).parse(await json("/promotions")),
		).not.toHaveLength(0);
		expect(
			z.array(shiftSummary).parse(await json("/shift-summary")),
		).not.toHaveLength(0);
	});

	it("promotions: usage and discount per promo, paid only, no-promo orders skipped", async () => {
		const res = await get(`/promotions${Q}`);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as Env2<Array<Record<string, unknown>>>;
		expect(data).toEqual([
			{
				promotionId: "pr1",
				name: "Diskon 10%",
				discountType: "percentage",
				discountValue: 10,
				usageCount: 2,
				totalDiscount: 3000,
			},
			{
				promotionId: "pr2",
				name: "Potongan 5rb",
				discountType: "fixed",
				discountValue: 5000,
				usageCount: 1,
				totalDiscount: 5000,
			},
		]);
	});

	it("promotions: Jakarta day bounds and empty range", async () => {
		const next = (await (
			await get("/promotions?startDate=2026-05-11&endDate=2026-05-11")
		).json()) as Env2<unknown[]>;
		// only b2 (05-10 17:00 UTC = 05-11 Jakarta); b1 belongs to 05-09
		expect(next.data).toMatchObject([{ promotionId: "pr1", usageCount: 1 }]);
		const empty = (await (
			await get("/promotions?startDate=2030-01-01&endDate=2030-01-02")
		).json()) as Env2<unknown[]>;
		expect(empty.data).toEqual([]);
	});

	it("shift-summary: per shift totals, NULL cash fields, row count = shifts in range", async () => {
		const res = await get(`/shift-summary${Q}`);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as Env2<Array<Record<string, unknown>>>;
		// s3 starts 2026-05-10 17:00 UTC = 05-11 Jakarta: out
		expect(data.map((r) => r.shiftId)).toEqual(["s2", "s1"]);
		expect(data[1]).toMatchObject({
			cashierName: "manager",
			status: "closed",
			startingCash: 100000,
			endingCash: 250000,
			expectedCash: 240000,
			cashDifference: 10000,
			orderCount: 2,
			totalSales: 27000,
		});
		expect(data[0]).toMatchObject({
			status: "open",
			endTime: null,
			endingCash: null,
			expectedCash: null,
			cashDifference: null,
			orderCount: 2,
			totalSales: 12000,
		});
	});

	it("shift-summary: shift without sales and empty range", async () => {
		const r = (await (
			await get("/shift-summary?startDate=2026-05-11&endDate=2026-05-11")
		).json()) as Env2<Array<Record<string, unknown>>>;
		expect(r.data).toHaveLength(1);
		expect(r.data[0]).toMatchObject({
			shiftId: "s3",
			orderCount: 0,
			totalSales: 0,
		});
		const e = (await (
			await get("/shift-summary?startDate=2030-01-01&endDate=2030-01-02")
		).json()) as Env2<unknown[]>;
		expect(e.data).toEqual([]);
	});

	it.each(["/promotions", "/shift-summary"])(
		"%s: 400 on invalid dates",
		async (p) => {
			for (const q of [
				"",
				"?startDate=2026-05-10",
				"?startDate=bad&endDate=2026-05-10",
				"?startDate=2026-05-11&endDate=2026-05-10",
			]) {
				expect((await get(`${p}${q}`)).status, q).toBe(400);
			}
		},
	);

	it.each(["/promotions", "/shift-summary"])(
		"%s: cashier 403, anonymous 401",
		async (p) => {
			expect((await get(`${p}${Q}`, cashier)).status).toBe(403);
			expect((await SELF.fetch(`${BASE}${p}${Q}`)).status).toBe(401);
		},
	);
});
