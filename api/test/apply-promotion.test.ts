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
	status: string;
	grossTotal: number;
	discountAmount: number;
	netTotal: number;
	appliedPromotionId: string | null;
	changeDue?: number | null;
	items: Array<{ discountAmount: number; netSubtotal: number }>;
};

describe("POST /orders/:id/apply-promotion", () => {
	let cashier = "";
	let admin = "";
	let n = 0;

	const req = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				"Idempotency-Key": `ap-${++n}`,
				Origin: "http://localhost:5173",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const apply = (orderId: string, promotionId: unknown, cookie = cashier) =>
		req("POST", `/orders/${orderId}/apply-promotion`, cookie, { promotionId });
	const data = async (res: Response) =>
		((await res.json()) as { data: Order }).data;

	// one product per order so stock never runs out
	const makeOrder = async (prices: number[]) => {
		const items = [];
		for (const price of prices) {
			const pid = `ap-p-${++n}`;
			await db()
				.prepare(
					"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, 0, 100)",
				)
				.bind(pid, pid, price)
				.run();
			items.push({ productId: pid, quantity: 1 });
		}
		const res = await req("POST", "/orders", cashier, { items });
		expect(res.status).toBe(201);
		return data(res);
	};
	const makePromo = async (p: {
		type: "percentage" | "fixed";
		value: number;
		max?: number;
		min?: number;
		active?: boolean;
		deleted?: boolean;
		start?: string;
		end?: string;
	}) => {
		const id = `ap-promo-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, max_discount_amount, min_order_amount, is_active, deleted_at, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
			)
			.bind(
				id,
				id,
				p.type,
				p.value,
				p.max ?? null,
				p.min ?? 0,
				p.active === false ? 0 : 1,
				p.deleted ? "2026-01-01T00:00:00.000Z" : null,
				p.start ?? null,
				p.end ?? null,
			)
			.run();
		return id;
	};
	const setStatus = (id: string, status: string) =>
		db()
			.prepare("UPDATE orders SET status = ? WHERE id = ?")
			.bind(status, id)
			.run();
	const logCount = (entityId: string) =>
		vi.waitFor(async () => {
			const row = await db()
				.prepare(
					"SELECT COUNT(*) AS n FROM activity_logs WHERE entity_id = ? AND action_type = 'UPDATE'",
				)
				.bind(entityId)
				.first<{ n: number }>();
			if (!row?.n) throw new Error("activity log not written yet");
			return row.n;
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			)
			.run();
		cashier = await seedUser("ap-csh", "cashier");
		admin = await seedUser("ap-adm", "admin");
	});

	it("percentage without cap: cashier allowed, rounds down, lines sum to the order discount, logs", async () => {
		// gross 15001, 10% = 1500.1 -> 1500
		const order = await makeOrder([10000, 5001]);
		const promo = await makePromo({ type: "percentage", value: 10 });
		const res = await apply(order.id, promo);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({
			grossTotal: 15001,
			discountAmount: 1500,
			netTotal: 13501,
			appliedPromotionId: promo,
		});
		expect(o.items.reduce((a, i) => a + i.discountAmount, 0)).toBe(1500);
		expect(o.items.reduce((a, i) => a + i.netSubtotal, 0)).toBe(13501);
		// persisted, including the lines
		const lines = await db()
			.prepare(
				"SELECT SUM(net_subtotal) AS s FROM order_items WHERE order_id = ?",
			)
			.bind(order.id)
			.first<{ s: number }>();
		expect(lines?.s).toBe(13501);
		expect(await logCount(order.id)).toBe(1);
	});

	it("percentage with maxDiscountAmount cap; admin allowed", async () => {
		const order = await makeOrder([100000]);
		const promo = await makePromo({
			type: "percentage",
			value: 50,
			max: 12000,
		});
		const res = await apply(order.id, promo, admin);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({ discountAmount: 12000, netTotal: 88000 });
	});

	it("fixed larger than gross: net is 0, never negative", async () => {
		const order = await makeOrder([8000]);
		const promo = await makePromo({ type: "fixed", value: 50000 });
		const res = await apply(order.id, promo);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({ discountAmount: 8000, netTotal: 0 });
		expect(o.items[0]).toMatchObject({ discountAmount: 8000, netSubtotal: 0 });
	});

	it("fixed smaller than gross", async () => {
		const order = await makeOrder([30000]);
		const promo = await makePromo({ type: "fixed", value: 5000 });
		const res = await apply(order.id, promo);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({ discountAmount: 5000, netTotal: 25000 });
	});

	it("below minOrderAmount: 400, order untouched", async () => {
		const order = await makeOrder([9000]);
		const promo = await makePromo({ type: "fixed", value: 1000, min: 10000 });
		expect((await apply(order.id, promo)).status).toBe(400);
		const row = await db()
			.prepare(
				"SELECT discount_amount, applied_promotion_id FROM orders WHERE id = ?",
			)
			.bind(order.id)
			.first();
		expect(row).toEqual({ discount_amount: 0, applied_promotion_id: null });
	});

	const day = 86_400_000;
	const iso = (offset: number) => new Date(Date.now() + offset).toISOString();

	it("ORD-N23 expired or not-yet-started promotion: 400, order untouched (#369)", async () => {
		for (const dates of [
			{ end: iso(-day) },
			{ start: iso(day) },
			{ start: iso(day), end: iso(2 * day) },
		]) {
			const order = await makeOrder([10000]);
			const promo = await makePromo({ type: "fixed", value: 1000, ...dates });
			expect((await apply(order.id, promo)).status).toBe(400);
			const row = await db()
				.prepare(
					"SELECT discount_amount, applied_promotion_id FROM orders WHERE id = ?",
				)
				.bind(order.id)
				.first();
			expect(row).toEqual({ discount_amount: 0, applied_promotion_id: null });
		}
	});

	it("ORD-P18 promotion inside its date window is applied; date-only end_date is valid through that day (#369)", async () => {
		const today = iso(0).slice(0, 10);
		for (const dates of [
			{ start: iso(-day), end: iso(day) },
			{ start: today, end: today },
			{ start: iso(-day) },
			{ end: iso(day) },
		]) {
			const order = await makeOrder([10000]);
			const promo = await makePromo({ type: "fixed", value: 1000, ...dates });
			const res = await apply(order.id, promo);
			expect(res.status).toBe(200);
			expect(await data(res)).toMatchObject({ discountAmount: 1000 });
		}
	});

	it("ORD-P19 fixed discount that does not divide evenly across lines: line sums equal the order totals, no negative line (#370)", async () => {
		const lineSums = async (id: string) =>
			db()
				.prepare(
					"SELECT SUM(discount_amount) AS d, SUM(net_subtotal) AS s, MIN(net_subtotal) AS m FROM order_items WHERE order_id = ?",
				)
				.bind(id)
				.first<{ d: number; s: number; m: number }>();
		const even = await makeOrder([10000, 10000, 10000]);
		const o = await data(
			await apply(even.id, await makePromo({ type: "fixed", value: 1000 })),
		);
		expect(o).toMatchObject({ discountAmount: 1000, netTotal: 29000 });
		expect(await lineSums(even.id)).toMatchObject({ d: 1000, s: 29000 });

		const uneven = await makeOrder([1000, 5000, 5000]);
		const u = await data(
			await apply(uneven.id, await makePromo({ type: "fixed", value: 10000 })),
		);
		expect(u).toMatchObject({ discountAmount: 10000, netTotal: 1000 });
		const sums = await lineSums(uneven.id);
		expect(sums).toMatchObject({ d: 10000, s: 1000 });
		expect(sums?.m).toBeGreaterThanOrEqual(0);
	});

	it("paid, cancelled and refunded orders: 400", async () => {
		const promo = await makePromo({ type: "fixed", value: 1000 });
		for (const status of ["paid", "cancelled", "refunded"]) {
			const order = await makeOrder([5000]);
			await setStatus(order.id, status);
			expect((await apply(order.id, promo)).status).toBe(400);
		}
		const ready = await makeOrder([5000]);
		await setStatus(ready.id, "ready");
		expect((await apply(ready.id, promo)).status).toBe(200);
	});

	it("unknown order 404; unknown or soft-deleted promotion 404; inactive 400", async () => {
		const order = await makeOrder([5000]);
		expect(
			(await apply("nope", await makePromo({ type: "fixed", value: 1 })))
				.status,
		).toBe(404);
		expect((await apply(order.id, "nope")).status).toBe(404);
		const deleted = await makePromo({
			type: "fixed",
			value: 1000,
			deleted: true,
		});
		expect((await apply(order.id, deleted)).status).toBe(404);
		const inactive = await makePromo({
			type: "fixed",
			value: 1000,
			active: false,
		});
		expect((await apply(order.id, inactive)).status).toBe(400);
	});

	it("validation: missing, wrong type and empty promotionId: 400", async () => {
		const order = await makeOrder([5000]);
		const path = `/orders/${order.id}/apply-promotion`;
		expect((await req("POST", path, cashier, {})).status).toBe(400);
		expect((await apply(order.id, 5)).status).toBe(400);
		expect((await apply(order.id, "")).status).toBe(400);
	});

	it("promotionId null removes the promotion and resets the discount", async () => {
		const order = await makeOrder([20000]);
		const promo = await makePromo({ type: "fixed", value: 5000 });
		const first = await apply(order.id, promo);
		expect(first.status).toBe(200);
		expect((await data(first)).netTotal).toBe(15000);
		const res = await apply(order.id, null);
		expect(res.status).toBe(200);
		const o = await data(res);
		expect(o).toMatchObject({
			discountAmount: 0,
			netTotal: 20000,
			appliedPromotionId: null,
		});
		expect(o.items[0]).toMatchObject({ discountAmount: 0, netSubtotal: 20000 });
		// removing on an order without promotion is fine too
		expect((await apply(order.id, null)).status).toBe(200);
	});

	it("applying another promotion replaces the previous one", async () => {
		const order = await makeOrder([20000]);
		await apply(order.id, await makePromo({ type: "fixed", value: 5000 }));
		const o = await data(
			await apply(order.id, await makePromo({ type: "percentage", value: 10 })),
		);
		expect(o).toMatchObject({ discountAmount: 2000, netTotal: 18000 });
	});

	it("pay/manual after a promotion uses the net total for the change-due check", async () => {
		const order = await makeOrder([20000]);
		await apply(order.id, await makePromo({ type: "fixed", value: 5000 }));
		const pay = (cashReceived: number) =>
			req("POST", `/orders/${order.id}/pay/manual`, cashier, {
				paymentMethodId: 1,
				cashReceived,
			});
		// below net total (15000): rejected, order stays open
		expect((await pay(14999)).status).toBe(400);
		// above net but below gross (20000): accepted, change from net
		const res = await pay(16000);
		expect(res.status).toBe(200);
		expect(await data(res)).toMatchObject({
			status: "paid",
			netTotal: 15000,
			cashReceived: 16000,
			changeDue: 1000,
		});
		// paid now: promotion can no longer change
		expect((await apply(order.id, null)).status).toBe(400);
	});
});
