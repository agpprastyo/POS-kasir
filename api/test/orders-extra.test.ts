/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("orders extra: promo rules, refund, and print-data", () => {
	let cashier = "";
	let admin = "";
	let n = 0;

	const req = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				"Idempotency-Key": `ox-${++n}`,
				Origin: "http://localhost:5173",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	const makeOrder = async (
		items: Array<{ productId: string; quantity: number }>,
	) => {
		const res = await req("POST", "/orders", cashier, { items });
		expect(res.status).toBe(201);
		return ((await res.json()) as { data: { id: string; netTotal: number } })
			.data;
	};

	const payOrder = async (orderId: string, amount: number) => {
		const res = await req("POST", `/orders/${orderId}/pay/manual`, cashier, {
			paymentMethodId: 1,
			cashReceived: amount,
		});
		expect(res.status).toBe(200);
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			)
			.run();
		await db()
			.prepare(
				"INSERT OR IGNORE INTO categories (id, name) VALUES (701, 'Minuman')",
			)
			.run();
		await db()
			.prepare(
				"INSERT OR IGNORE INTO cancellation_reasons (id, reason, is_active) VALUES (801, 'Salah pesan', 1), (802, 'Nonaktif', 0)",
			)
			.run();
		cashier = await seedAndSignIn("ox-csh", "cashier");
		admin = await seedAndSignIn("ox-adm", "admin");
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, status) VALUES ('ox-shift', 'ox-csh', 'open')",
			)
			.run();
	});

	it("apply-promotion rejects quota reached, misconfigured JSON, schedule window, and ineligible customer", async () => {
		const pid = `ox-p-${++n}`;
		await seedProduct(pid, { price: 20000, stock: 50, categoryId: 701 });
		const order = await makeOrder([{ productId: pid, quantity: 1 }]);

		const quotaId = `ox-quota-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, usage_limit, used_count) VALUES (?, ?, 'fixed', 1000, 1, 1, 1)",
			)
			.bind(quotaId, quotaId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: quotaId,
				})
			).status,
		).toBe(400);

		const badDaysId = `ox-baddays-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, days_of_week) VALUES (?, ?, 'fixed', 1000, 1, '{bad')",
			)
			.bind(badDaysId, badDaysId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: badDaysId,
				})
			).status,
		).toBe(400);

		const offHoursId = `ox-offhours-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, days_of_week) VALUES (?, ?, 'fixed', 1000, 1, '[9]')",
			)
			.bind(offHoursId, offHoursId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: offHoursId,
				})
			).status,
		).toBe(400);

		const custTargetId = `ox-cust-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, target_customer_ids) VALUES (?, ?, 'fixed', 1000, 1, '[\"other-customer\"]')",
			)
			.bind(custTargetId, custTargetId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: custTargetId,
				})
			).status,
		).toBe(400);

		const badProdTargetId = `ox-badprod-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, target_product_ids) VALUES (?, ?, 'fixed', 1000, 1, '{bad')",
			)
			.bind(badProdTargetId, badProdTargetId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: badProdTargetId,
				})
			).status,
		).toBe(400);

		const badCatTargetId = `ox-badcat-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, target_category_ids) VALUES (?, ?, 'fixed', 1000, 1, '{bad')",
			)
			.bind(badCatTargetId, badCatTargetId)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: badCatTargetId,
				})
			).status,
		).toBe(400);
	});

	it("apply-promotion handles product targeting, category targeting, and BOGO", async () => {
		const pid = `ox-p-${++n}`;
		await seedProduct(pid, { price: 10000, stock: 50, categoryId: 701 });
		const order = await makeOrder([{ productId: pid, quantity: 3 }]);

		const prodPromo = `ox-pp-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, target_product_ids) VALUES (?, ?, 'fixed', 2000, 1, ?)",
			)
			.bind(prodPromo, prodPromo, JSON.stringify([pid]))
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: prodPromo,
				})
			).status,
		).toBe(200);

		const catPromo = `ox-cp-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, target_category_ids) VALUES (?, ?, 'percentage', 10, 1, '[\"701\"]')",
			)
			.bind(catPromo, catPromo)
			.run();
		expect(
			(
				await req("POST", `/orders/${order.id}/apply-promotion`, cashier, {
					promotionId: catPromo,
				})
			).status,
		).toBe(200);

		const bogoPromo = `ox-bogo-${++n}`;
		await db()
			.prepare(
				"INSERT INTO promotions (id, name, discount_type, discount_value, is_active, buy_product_id, buy_quantity, free_product_id, free_quantity) VALUES (?, ?, 'fixed', 0, 1, ?, 2, ?, 1)",
			)
			.bind(bogoPromo, bogoPromo, pid, pid)
			.run();
		const bogoRes = await req(
			"POST",
			`/orders/${order.id}/apply-promotion`,
			cashier,
			{ promotionId: bogoPromo },
		);
		expect(bogoRes.status).toBe(200);
	});

	it("refund enforces RBAC 403, validation 400, inactive reason 400, 404, non-paid 400, and refunds paid order", async () => {
		const pid = `ox-p-${++n}`;
		await seedProduct(pid, { price: 15000, stock: 10 });
		const order = await makeOrder([{ productId: pid, quantity: 2 }]);

		expect(
			(
				await req("POST", `/orders/${order.id}/refund`, cashier, {
					reason: "no perm",
				})
			).status,
		).toBe(403);
		expect(
			(await req("POST", `/orders/${order.id}/refund`, admin, {})).status,
		).toBe(400);
		expect(
			(
				await req("POST", `/orders/${order.id}/refund`, admin, {
					cancellationReasonId: 802,
				})
			).status,
		).toBe(400);
		expect(
			(
				await req("POST", "/orders/no-such-order/refund", admin, {
					reason: "missing",
				})
			).status,
		).toBe(404);
		expect(
			(
				await req("POST", `/orders/${order.id}/refund`, admin, {
					reason: "not paid yet",
				})
			).status,
		).toBe(400);

		await payOrder(order.id, 30000);
		const refundRes = await req("POST", `/orders/${order.id}/refund`, admin, {
			cancellationReasonId: 801,
			cancellationNotes: "Barang cacat",
		});
		expect(refundRes.status).toBe(200);
		expect(
			((await refundRes.json()) as { data: { status: string } }).data.status,
		).toBe("refunded");
		const stockRow = await db()
			.prepare("SELECT stock FROM products WHERE id = ?")
			.bind(pid)
			.first<{ stock: number }>();
		expect(stockRow?.stock).toBe(10);
	});

	it("print-data returns 404 for unknown order and 200 for existing order", async () => {
		expect(
			(await req("GET", "/orders/no-such-order/print-data", cashier)).status,
		).toBe(404);
		const pid = `ox-p-${++n}`;
		await seedProduct(pid, { price: 5000, stock: 5 });
		const order = await makeOrder([{ productId: pid, quantity: 1 }]);
		const res = await req("GET", `/orders/${order.id}/print-data`, cashier);
		expect(res.status).toBe(200);
	});
});
