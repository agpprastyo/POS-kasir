/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "cashier" | "manager" | "admin") {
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

type Order = {
	id: string;
	orderNumber: string;
	status: string;
	grossTotal: number;
	discountAmount: number;
	netTotal: number;
	appliedPromotionId: string | null;
};

describe("checkout with promotions and order cancellation (#367)", () => {
	let cashier = "";
	let admin = "";
	let n = 0;

	const req = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				"Idempotency-Key": `cp-${++n}`,
				Origin: "http://localhost:5173",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const data = async (res: Response) =>
		((await res.json()) as { data: Order }).data;

	const seedProduct = async (price: number, stock: number) => {
		const id = `cp-p-${++n}`;
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, 0, ?)",
			)
			.bind(id, id, price, stock)
			.run();
		return id;
	};
	const stockOf = async (id: string) =>
		(
			await db()
				.prepare("SELECT stock FROM products WHERE id = ?")
				.bind(id)
				.first<{ stock: number }>()
		)?.stock;
	const checkout = async (items: Array<[string, number]>) => {
		const res = await req("POST", "/orders", cashier, {
			items: items.map(([productId, quantity]) => ({ productId, quantity })),
		});
		expect(res.status).toBe(201);
		return data(res);
	};
	const makePromo = async (p: {
		type: "percentage" | "fixed";
		value: number;
		max?: number;
		min?: number;
		active?: boolean;
		end?: string;
	}) => {
		const id = `cp-promo-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, max_discount_amount, min_order_amount, is_active, end_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(
				id,
				id,
				p.type,
				p.value,
				p.max ?? null,
				p.min ?? 0,
				p.active === false ? 0 : 1,
				p.end ?? null,
			)
			.run();
		return id;
	};
	const apply = (orderId: string, promotionId: string) =>
		req("POST", `/orders/${orderId}/apply-promotion`, cashier, { promotionId });
	const orderRow = (id: string) =>
		db()
			.prepare(
				"SELECT status, gross_total, discount_amount, net_total, applied_promotion_id FROM orders WHERE id = ?",
			)
			.bind(id)
			.first();
	const logs = async (entityId: string, action: string) => {
		const q = db()
			.prepare(
				"SELECT details FROM activity_logs WHERE entity_id = ? AND action_type = ?",
			)
			.bind(entityId, action);
		await vi.waitFor(async () =>
			expect((await q.all()).results.length).toBeGreaterThan(0),
		);
		return (await q.all<{ details: string }>()).results.map((r) =>
			JSON.parse(r.details),
		);
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			)
			.run();
		cashier = await seedUser("cp-csh", "cashier");
		admin = await seedUser("cp-adm", "admin");
	});

	it("ORD-P16 checkout, capped percentage promotion above the minimum, pay: totals persisted, stock deducted, change from net", async () => {
		const pid = await seedProduct(30000, 10);
		const order = await checkout([[pid, 2]]);
		expect(order.grossTotal).toBe(60000);
		expect(await stockOf(pid)).toBe(8);

		const promo = await makePromo({
			type: "percentage",
			value: 25,
			max: 10000,
			min: 50000,
		});
		const res = await apply(order.id, promo);
		expect(res.status).toBe(200);
		expect(await data(res)).toMatchObject({
			discountAmount: 10000, // 25% = 15000, capped
			netTotal: 50000,
			appliedPromotionId: promo,
		});

		const pay = await req("POST", `/orders/${order.id}/pay/manual`, cashier, {
			paymentMethodId: 1,
			cashReceived: 55000,
		});
		expect(pay.status).toBe(200);
		expect(await orderRow(order.id)).toEqual({
			status: "paid",
			gross_total: 60000,
			discount_amount: 10000,
			net_total: 50000,
			applied_promotion_id: promo,
		});
		expect(await stockOf(pid)).toBe(8);
	});

	it("ORD-P16 fixed promotion on a multi-line order keeps line sums equal to the order totals", async () => {
		const a = await seedProduct(10000, 5);
		const b = await seedProduct(7000, 5);
		const order = await checkout([
			[a, 1],
			[b, 3],
		]);
		const res = await apply(
			order.id,
			await makePromo({ type: "fixed", value: 4000 }),
		);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({
			grossTotal: 31000,
			discountAmount: 4000,
			netTotal: 27000,
		});
		const sum = await db()
			.prepare(
				"SELECT SUM(discount_amount) AS d, SUM(net_subtotal) AS s FROM order_items WHERE order_id = ?",
			)
			.bind(order.id)
			.first();
		expect(sum).toEqual({ d: 4000, s: 27000 });
	});

	it("ORD-N21 order below minOrderAmount is rejected with 400 and stays undiscounted", async () => {
		const pid = await seedProduct(40000, 5);
		const order = await checkout([[pid, 1]]);
		const res = await apply(
			order.id,
			await makePromo({ type: "percentage", value: 10, min: 50000 }),
		);
		expect(res.status).toBe(400);
		expect(await orderRow(order.id)).toMatchObject({
			discount_amount: 0,
			net_total: 40000,
			applied_promotion_id: null,
		});
	});

	it("ORD-N21 inactive promotion is rejected with 400", async () => {
		const pid = await seedProduct(40000, 5);
		const order = await checkout([[pid, 1]]);
		const res = await apply(
			order.id,
			await makePromo({ type: "fixed", value: 1000, active: false }),
		);
		expect(res.status).toBe(400);
		expect(await orderRow(order.id)).toMatchObject({ discount_amount: 0 });
	});

	it("ORD-N21 expired promotion (end_date in the past) is rejected with 400 and the order stays undiscounted (#390)", async () => {
		const pid = await seedProduct(40000, 5);
		const order = await checkout([[pid, 1]]);
		const res = await apply(
			order.id,
			await makePromo({
				type: "fixed",
				value: 1000,
				end: new Date(Date.now() - 86_400_000).toISOString(),
			}),
		);
		expect(res.status).toBe(400);
		expect(await orderRow(order.id)).toMatchObject({
			discount_amount: 0,
			net_total: 40000,
			applied_promotion_id: null,
		});
	});

	it("ORD-P17 cancelling an open order restores stock and keeps the order totals", async () => {
		const a = await seedProduct(10000, 10);
		const b = await seedProduct(5000, 4);
		const order = await checkout([
			[a, 2],
			[b, 1],
		]);
		const promo = await makePromo({ type: "fixed", value: 3000 });
		expect((await apply(order.id, promo)).status).toBe(200);
		expect([await stockOf(a), await stockOf(b)]).toEqual([8, 3]);

		const res = await req("POST", `/orders/${order.id}/cancel`, cashier, {
			cancellationNotes: "salah pesan",
		});
		expect(res.status).toBe(200);
		expect(await data(res)).toMatchObject({ status: "cancelled" });
		expect([await stockOf(a), await stockOf(b)]).toEqual([10, 4]);
		expect(await orderRow(order.id)).toEqual({
			status: "cancelled",
			gross_total: 25000,
			discount_amount: 3000,
			net_total: 22000,
			applied_promotion_id: promo,
		});
	});

	it("ORD-P17 cancel writes one CANCEL activity row with the order number", async () => {
		const pid = await seedProduct(1000, 3);
		const order = await checkout([[pid, 1]]);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, cashier, {})).status,
		).toBe(200);
		const rows = await logs(order.id, "CANCEL");
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ orderNumber: order.orderNumber });
	});

	it("ORD-P17 cancel records a stock_history row per line with change_amount = +quantity (#389)", async () => {
		const pid = await seedProduct(1000, 5);
		const order = await checkout([[pid, 2]]);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, cashier, {})).status,
		).toBe(200);
		const { results } = await db()
			.prepare(
				"SELECT change_amount, previous_stock, new_stock, user_id, reason FROM stock_history WHERE product_id = ? ORDER BY rowid",
			)
			.bind(pid)
			.all();
		expect(results).toEqual([
			{
				change_amount: -2,
				previous_stock: 5,
				new_stock: 3,
				user_id: "cp-csh",
				reason: `Order ${order.orderNumber}`,
			},
			{
				change_amount: 2,
				previous_stock: 3,
				new_stock: 5,
				user_id: "cp-csh",
				reason: `Cancel ${order.orderNumber}`,
			},
		]);
	});

	it("ORD-N22 cancelling twice answers 400 and restores stock only once", async () => {
		const pid = await seedProduct(1000, 5);
		const order = await checkout([[pid, 2]]);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, cashier, {})).status,
		).toBe(200);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, cashier, {})).status,
		).toBe(400);
		expect(await stockOf(pid)).toBe(5);
	});

	it("ORD-N22 cashier cannot cancel a paid order (403, stock unchanged); admin can and stock returns", async () => {
		const pid = await seedProduct(2000, 5);
		const order = await checkout([[pid, 2]]);
		const pay = await req("POST", `/orders/${order.id}/pay/manual`, cashier, {
			paymentMethodId: 1,
			cashReceived: 4000,
		});
		expect(pay.status).toBe(200);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, cashier, {})).status,
		).toBe(403);
		expect(await stockOf(pid)).toBe(3);
		expect(
			(await req("POST", `/orders/${order.id}/cancel`, admin, {})).status,
		).toBe(200);
		expect(await stockOf(pid)).toBe(5);
	});

	it("ORD-N22 cancelling an unknown order answers 404", async () => {
		expect((await req("POST", "/orders/nope/cancel", cashier, {})).status).toBe(
			404,
		);
	});
});
