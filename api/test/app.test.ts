/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildEscPosReceipt } from "../src/lib/escpos";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

async function seedUser(opts: {
	id: string;
	email: string;
	password: string;
	role: "cashier" | "manager" | "admin";
	isActive?: boolean;
}) {
	const db = (env as TestEnv).DB;
	const passwordHash = await hashPassword(opts.password);
	const now = Date.now();
	await db
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), ?, ?, ?)",
		)
		.bind(
			opts.id,
			opts.role,
			opts.email,
			opts.role,
			opts.role,
			opts.isActive === false ? 0 : 1,
			now,
			now,
		)
		.run();
	await db
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${opts.id}`, opts.id, opts.id, passwordHash, now, now)
		.run();
}

async function signIn(email: string, password: string): Promise<string> {
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({ email, password }),
	});
	expect(res.status).toBe(200);
	const cookie = res.headers.get("set-cookie");
	expect(cookie).toBeTruthy();
	return cookie?.split(";")[0] ?? "";
}

describe("POS-Kasir Worker", () => {
	beforeAll(async () => {
		const testEnv = env as TestEnv;
		await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
	});

	it("builds valid ESC/POS base64 receipt for Web Bluetooth", () => {
		const result = buildEscPosReceipt({
			orderNumber: "ORD-TEST-01",
			createdAt: "2026-12-06T12:00:00.000Z",
			type: "dine_in",
			cashierName: "kasir1",
			storeName: "Toko Contoh",
			items: [
				{
					name: "Kopi Susu",
					quantity: 2,
					priceAtSale: 18000,
					netSubtotal: 36000,
				},
			],
			grossTotal: 36000,
			discountAmount: 0,
			netTotal: 36000,
			cashReceived: 50000,
			changeDue: 14000,
			paymentMethod: "Tunai",
		});

		expect(result.escposBase64).toBeTruthy();
		expect(result.textPreview).toContain("Toko Contoh");
		expect(result.textPreview).toContain("ORD-TEST-01");
	});

	it("rejects unauthenticated requests to protected endpoints", async () => {
		const res = await SELF.fetch("http://example.com/api/v1/products");
		expect(res.status).toBe(401);
	});

	it("returns 401 on /api/v1/ws without a session and 426 when authenticated without websocket upgrade", async () => {
		const res = await SELF.fetch("http://example.com/api/v1/ws");
		expect(res.status).toBe(401);
		await seedUser({
			id: "u-ws",
			email: "ws@example.com",
			password: "password123",
			role: "cashier",
		});
		const authed = await SELF.fetch("http://localhost:8787/api/v1/ws", {
			headers: { Cookie: await signIn("ws@example.com", "password123") },
		});
		expect(authed.status).toBe(426);
	});

	it("can call OrderSyncDO RPC broadcastOrderEvent", async () => {
		const stub = (env as unknown as Env).ORDER_SYNC_DO.getByName("test-store");
		const count = await stub.broadcastOrderEvent({
			type: "order:created",
			orderId: "ord-1",
			orderNumber: "ORD-1",
			status: "open",
			timestamp: new Date().toISOString(),
		});
		expect(count).toBe(0);
	});

	it("blocks public sign-up once a user exists (bootstrap is the only exception, #129)", async () => {
		const signUp = (email: string, name: string) =>
			SELF.fetch("http://localhost:8787/api/auth/sign-up/email", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ name, email, password: "password123" }),
			});
		// First user on an empty table bootstraps as super_admin.
		expect((await signUp("owner@example.com", "Owner")).ok).toBe(true);
		const res = await signUp("attacker@example.com", "Attacker");
		expect(res.status).toBe(403);
	});

	it("enforces role matrix and isActive on protected endpoints", async () => {
		await seedUser({
			id: "u-manager",
			email: "manager@example.com",
			password: "password123",
			role: "manager",
		});
		await seedUser({
			id: "u-inactive",
			email: "inactive@example.com",
			password: "password123",
			role: "cashier",
			isActive: false,
		});

		await seedUser({
			id: "u-order-cashier",
			email: "order-cashier@example.com",
			password: "password123",
			role: "cashier",
		});

		const cashierCookie = await signIn(
			"order-cashier@example.com",
			"password123",
		);
		const managerCookie = await signIn("manager@example.com", "password123");
		const inactiveCookie = await signIn("inactive@example.com", "password123");

		// Cashier cannot access manager reports or users list
		const cashierReport = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/dashboard-summary",
			{
				headers: { Cookie: cashierCookie },
			},
		);
		expect(cashierReport.status).toBe(403);

		// Manager can access reports
		const managerReport = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/dashboard-summary",
			{
				headers: { Cookie: managerCookie },
			},
		);
		expect(managerReport.status).toBe(200);

		// Deactivated user is rejected
		const inactiveRes = await SELF.fetch(
			"http://localhost:8787/api/v1/products",
			{
				headers: { Cookie: inactiveCookie },
			},
		);
		expect(inactiveRes.status).toBe(403);
	});

	it("deducts stock atomically on order creation and rejects insufficient stock", async () => {
		const db = (env as TestEnv).DB;
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
			)
			.bind("prod-1", "Espresso", 15000, 5000, 5)
			.run();

		await seedUser({
			id: "u-order-cashier",
			email: "order-cashier@example.com",
			password: "password123",
			role: "cashier",
		});

		const cashierCookie = await signIn(
			"order-cashier@example.com",
			"password123",
		);

		const okOrder = await SELF.fetch("http://localhost:8787/api/v1/orders", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": "test-order-1",
				Cookie: cashierCookie,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				type: "dine_in",
				items: [{ productId: "prod-1", quantity: 2 }],
			}),
		});
		expect(okOrder.status).toBe(201);

		const rowAfterOk = await db
			.prepare("SELECT stock FROM products WHERE id = ?")
			.bind("prod-1")
			.first<{ stock: number }>();
		expect(rowAfterOk?.stock).toBe(3);

		const failOrder = await SELF.fetch("http://localhost:8787/api/v1/orders", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": "test-order-2",
				Cookie: cashierCookie,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				type: "dine_in",
				items: [{ productId: "prod-1", quantity: 10 }],
			}),
		});
		expect(failOrder.status).toBe(409);

		const rowAfterFail = await db
			.prepare("SELECT stock FROM products WHERE id = ?")
			.bind("prod-1")
			.first<{ stock: number }>();
		expect(rowAfterFail?.stock).toBe(3);
	});

	it("never oversells under parallel order creation and leaves no partial order", async () => {
		const db = (env as TestEnv).DB;
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
			)
			.bind("prod-race", "Race Item", 10000, 4000, 2)
			.run();
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
			)
			.bind("prod-plenty", "Plenty Item", 10000, 4000, 100)
			.run();
		await seedUser({
			id: "u-race-cashier",
			email: "race-cashier@example.com",
			password: "password123",
			role: "cashier",
		});
		const cookie = await signIn("race-cashier@example.com", "password123");
		const post = (key: string, items: unknown[]) =>
			SELF.fetch("http://localhost:8787/api/v1/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": key,
					Cookie: cookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ type: "dine_in", items }),
			});

		// Positive: only as many parallel orders succeed as stock allows
		const results = await Promise.all(
			Array.from({ length: 6 }, (_, i) =>
				post(`race-${i}`, [{ productId: "prod-race", quantity: 2 }]),
			),
		);
		const statuses = results.map((r) => r.status);
		expect(statuses.filter((s) => s === 201)).toHaveLength(1);
		expect(statuses.filter((s) => s === 409)).toHaveLength(5);

		const stock = await db
			.prepare("SELECT stock FROM products WHERE id = ?")
			.bind("prod-race")
			.first<{ stock: number }>();
		expect(stock?.stock).toBe(0);
		const sold = await db
			.prepare(
				"SELECT COALESCE(SUM(quantity), 0) AS n FROM order_items WHERE product_id = ?",
			)
			.bind("prod-race")
			.first<{ n: number }>();
		expect(sold?.n).toBe(2);
		const history = await db
			.prepare("SELECT COUNT(*) AS n FROM stock_history WHERE product_id = ?")
			.bind("prod-race")
			.first<{ n: number }>();
		expect(history?.n).toBe(1);

		// Negative: a multi-item order that fails on one item rolls back everything
		const ordersBefore = await db
			.prepare("SELECT COUNT(*) AS n FROM orders")
			.first<{ n: number }>();
		const itemsBefore = await db
			.prepare("SELECT COUNT(*) AS n FROM order_items")
			.first<{ n: number }>();
		const fail = await post("race-mixed", [
			{ productId: "prod-plenty", quantity: 5 },
			{ productId: "prod-race", quantity: 1 },
		]);
		expect(fail.status).toBe(409);
		const plenty = await db
			.prepare("SELECT stock FROM products WHERE id = ?")
			.bind("prod-plenty")
			.first<{ stock: number }>();
		expect(plenty?.stock).toBe(100);
		expect(
			(
				await db
					.prepare("SELECT COUNT(*) AS n FROM orders")
					.first<{ n: number }>()
			)?.n,
		).toBe(ordersBefore?.n);
		expect(
			(
				await db
					.prepare("SELECT COUNT(*) AS n FROM order_items")
					.first<{ n: number }>()
			)?.n,
		).toBe(itemsBefore?.n);

		// Batch that hits the stock guard rolls back earlier statements too
		await expect(
			db.batch([
				db.prepare(
					"UPDATE products SET stock = stock - 5 WHERE id = 'prod-plenty'",
				),
				db.prepare(
					"UPDATE products SET stock = stock - 1 WHERE id = 'prod-race'",
				),
			]),
		).rejects.toThrow();
		expect(
			(
				await db
					.prepare("SELECT stock FROM products WHERE id = 'prod-plenty'")
					.first<{ stock: number }>()
			)?.stock,
		).toBe(100);

		// DB-level guard: stock can never be driven negative
		await expect(
			db
				.prepare("UPDATE products SET stock = stock - 1 WHERE id = ?")
				.bind("prod-race")
				.run(),
		).rejects.toThrow();
	});

	it("records cumulative stock history for repeated products and rolls back on trigger abort", async () => {
		const db = (env as TestEnv).DB;
		for (const [id, stock] of [
			["prod-dup", 5],
			["prod-dup-fail", 3],
		] as const) {
			await db
				.prepare(
					"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, 10000, 4000, ?)",
				)
				.bind(id, id, stock)
				.run();
		}
		await seedUser({
			id: "u-dup-cashier",
			email: "dup-cashier@example.com",
			password: "password123",
			role: "cashier",
		});
		const cookie = await signIn("dup-cashier@example.com", "password123");
		const post = (key: string, items: unknown[]) =>
			SELF.fetch("http://localhost:8787/api/v1/orders", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": key,
					Cookie: cookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ type: "dine_in", items }),
			});
		const stockOf = async (id: string) =>
			(
				await db
					.prepare("SELECT stock FROM products WHERE id = ?")
					.bind(id)
					.first<{ stock: number }>()
			)?.stock;

		// Positive: same product twice, history is cumulative 5->3 then 3->1
		const okRes = await post("dup-ok", [
			{ productId: "prod-dup", quantity: 2 },
			{ productId: "prod-dup", quantity: 2 },
		]);
		expect(okRes.status).toBe(201);
		expect(await stockOf("prod-dup")).toBe(1);
		const { results: hist } = await db
			.prepare(
				"SELECT previous_stock AS prev, new_stock AS next, change_amount AS delta FROM stock_history WHERE product_id = ? ORDER BY rowid",
			)
			.bind("prod-dup")
			.all<{ prev: number; next: number; delta: number }>();
		expect(hist).toEqual([
			{ prev: 5, next: 3, delta: -2 },
			{ prev: 3, next: 1, delta: -2 },
		]);

		// Negative: pre-check passes per item, trigger aborts the batch -> 409, nothing persisted
		const count = async (table: string) =>
			(
				await db
					.prepare(`SELECT COUNT(*) AS n FROM ${table}`)
					.first<{ n: number }>()
			)?.n;
		const before = [
			await count("orders"),
			await count("order_items"),
			await count("stock_history"),
		];
		const failRes = await post("dup-fail", [
			{ productId: "prod-dup-fail", quantity: 2 },
			{ productId: "prod-dup-fail", quantity: 2 },
		]);
		expect(failRes.status).toBe(409);
		expect(((await failRes.json()) as { message: string }).message).toBe(
			"Insufficient stock",
		);
		expect(await stockOf("prod-dup-fail")).toBe(3);
		expect([
			await count("orders"),
			await count("order_items"),
			await count("stock_history"),
		]).toEqual(before);
	});

	it("only blocks stock updates that push stock below zero (restock/cancel on legacy negative rows pass)", async () => {
		const db = (env as TestEnv).DB;
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('prod-neg', 'Neg', 1, 1, 0)",
			)
			.run();
		// Simulate legacy oversold row (bypass trigger by dropping/recreating is not needed: 0 -> -2 is blocked)
		await expect(
			db.prepare("UPDATE products SET stock = -2 WHERE id = 'prod-neg'").run(),
		).rejects.toThrow();
		const migration = (env as TestEnv).TEST_MIGRATIONS.find((m) =>
			m.name.includes("products_stock_non_negative"),
		);
		expect(migration).toBeTruthy();
		await db.batch([
			db.prepare("DROP TRIGGER trg_products_stock_non_negative_update"),
			db.prepare("UPDATE products SET stock = -2 WHERE id = 'prod-neg'"),
			// re-apply the real migration: proves it is re-runnable and restores the trigger
			...(migration?.queries ?? []).map((q) => db.prepare(q)),
		]);
		// Restock that stays negative (cancel path) passes
		await db
			.prepare("UPDATE products SET stock = stock + 1 WHERE id = 'prod-neg'")
			.run();
		expect(
			(
				await db
					.prepare("SELECT stock FROM products WHERE id = 'prod-neg'")
					.first<{ stock: number }>()
			)?.stock,
		).toBe(-1);
		// Decrement still blocked
		await expect(
			db
				.prepare("UPDATE products SET stock = stock - 1 WHERE id = 'prod-neg'")
				.run(),
		).rejects.toThrow();
	});

	it("collapses parallel and replayed requests with the same Idempotency-Key", async () => {
		const db = (env as TestEnv).DB;
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
			)
			.bind("prod-idem", "Idem Item", 10000, 4000, 20)
			.run();
		await seedUser({
			id: "u-idem-cashier",
			email: "idem-cashier@example.com",
			password: "password123",
			role: "cashier",
		});
		const cookie = await signIn("idem-cashier@example.com", "password123");
		const post = (path: string, key: string, body: unknown) =>
			SELF.fetch(`http://localhost:8787/api/v1${path}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": key,
					Cookie: cookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify(body),
			});
		const order = {
			type: "dine_in",
			items: [{ productId: "prod-idem", quantity: 2 }],
		};
		const count = async (sqlText: string) =>
			(await db.prepare(sqlText).first<{ n: number }>())?.n;
		const stockOf = async () =>
			(
				await db
					.prepare("SELECT stock FROM products WHERE id = 'prod-idem'")
					.first<{ stock: number }>()
			)?.stock;

		// 5 parallel requests per key, 4 keys at once: one order per key, one stock
		// deduction per key, every response for a key carries the same order id
		const keys = ["idem-par", "idem-par-b", "idem-par-c", "idem-par-d"];
		const all = await Promise.all(
			keys.flatMap((k) =>
				Array.from({ length: 5 }, async () => {
					const r = await post("/orders", k, order);
					return {
						k,
						status: r.status,
						id: (await r.json<{ data: { id: string } }>()).data?.id,
					};
				}),
			),
		);
		expect(all.every((r) => r.status === 201)).toBe(true);
		for (const k of keys) {
			expect(new Set(all.filter((r) => r.k === k).map((r) => r.id)).size).toBe(
				1,
			);
		}
		const orderId = all[0]?.id;
		expect(await count("SELECT COUNT(*) AS n FROM orders")).toBe(4);
		expect(await stockOf()).toBe(12);

		// Replay after completion returns the stored response
		const replay = await post("/orders", "idem-par", order);
		expect(replay.status).toBe(201);
		expect((await replay.json<{ data: { id: string } }>()).data.id).toBe(
			orderId,
		);
		expect(await count("SELECT COUNT(*) AS n FROM orders")).toBe(4);
		expect(await stockOf()).toBe(12);

		// ORD-N23 same key, different body: 422, no new order, no stock change
		const mismatch = await post("/orders", "idem-par", {
			type: "dine_in",
			items: [{ productId: "prod-idem", quantity: 3 }],
		});
		expect(mismatch.status).toBe(422);
		expect(await count("SELECT COUNT(*) AS n FROM orders")).toBe(4);
		expect(await stockOf()).toBe(12);

		// Different key creates a different order
		const other = await post("/orders", "idem-other", order);
		expect(other.status).toBe(201);
		expect((await other.json<{ data: { id: string } }>()).data.id).not.toBe(
			orderId,
		);
		expect(await stockOf()).toBe(10);

		// Failed (non-2xx) responses are not cached: same key can retry
		const bad = {
			type: "dine_in",
			items: [{ productId: "prod-idem", quantity: 999 }],
		};
		expect((await post("/orders", "idem-fail", bad)).status).toBe(409);
		await db
			.prepare("UPDATE products SET stock = 1000 WHERE id = 'prod-idem'")
			.run();
		expect((await post("/orders", "idem-fail", bad)).status).toBe(201);

		// pay/manual: parallel with same key pays once, all get the same response
		await db
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Cash')",
			)
			.run();
		const pays = await Promise.all(
			Array.from({ length: 5 }, () =>
				post(`/orders/${orderId}/pay/manual`, "idem-pay", {
					cashReceived: 50000,
				}),
			),
		);
		expect(pays.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
		const paidBodies = await Promise.all(
			pays.map((r) => r.json<{ data: { id: string; status: string } }>()),
		);
		expect(
			paidBodies.every(
				(b) => b.data.id === orderId && b.data.status === "paid",
			),
		).toBe(true);
	});

	it("returns 200 on products, orders, and reports endpoints for authenticated manager", async () => {
		const db = (env as TestEnv).DB;
		await seedUser({
			id: "mgr-report-1",
			email: "manager@example.com",
			password: "password123",
			role: "manager",
		});
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
			)
			.bind("prod-report-1", "Latte", 25000, 10000, 5)
			.run();

		const managerCookie = await signIn("manager@example.com", "password123");

		const createOrderRes = await SELF.fetch(
			"http://localhost:8787/api/v1/orders",
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": "test-order-report-1",
					Cookie: managerCookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({
					type: "dine_in",
					items: [{ productId: "prod-report-1", quantity: 1 }],
				}),
			},
		);
		expect(createOrderRes.status).toBe(201);

		const productsRes = await SELF.fetch(
			"http://localhost:8787/api/v1/products",
			{
				headers: { Cookie: managerCookie },
			},
		);
		expect(productsRes.status).toBe(200);
		const productsJson = (await productsRes.json()) as {
			data: Array<{ id: string; name: string }>;
		};
		expect(productsJson.data.length).toBeGreaterThanOrEqual(1);

		const ordersRes = await SELF.fetch("http://localhost:8787/api/v1/orders", {
			headers: { Cookie: managerCookie },
		});
		expect(ordersRes.status).toBe(200);
		const ordersJson = (await ordersRes.json()) as {
			data: Array<{ id: string }>;
		};
		expect(ordersJson.data.length).toBeGreaterThanOrEqual(1);

		const summaryRes = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/dashboard-summary",
			{
				headers: { Cookie: managerCookie },
			},
		);
		expect(summaryRes.status).toBe(200);

		const lowStockRes = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/low-stock",
			{
				headers: { Cookie: managerCookie },
			},
		);
		expect(lowStockRes.status).toBe(200);

		const salesRes = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/sales",
			{
				headers: { Cookie: managerCookie },
			},
		);
		expect(salesRes.status).toBe(200);
	});

	it("writes activity rows on mutations and lists them for admin", async () => {
		const db = (env as TestEnv).DB;
		await seedUser({
			id: "u-log-admin",
			email: "log-admin@example.com",
			password: "password123",
			role: "admin",
		});
		const cookie = await signIn("log-admin@example.com", "password123");
		const res = await SELF.fetch("http://localhost:8787/api/v1/products", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: cookie,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ name: "Logged Item", price: 5000 }),
		});
		expect(res.status).toBe(201);
		const product = (await res.json<{ data: { id: string } }>()).data;

		// The insert runs in waitUntil, after the response: wait for it to land.
		await vi.waitFor(async () =>
			expect(
				await db
					.prepare("SELECT id FROM activity_logs WHERE entity_id = ?")
					.bind(product.id)
					.first(),
			).not.toBeNull(),
		);

		const list = await SELF.fetch(
			"http://localhost:8787/api/v1/activity-logs",
			{ headers: { Cookie: cookie } },
		);
		expect(list.status).toBe(200);
		const rows = (await list.json<{ data: Record<string, unknown>[] }>()).data;
		const created = rows.find((r) => r.entityId === product.id);
		expect(created).toMatchObject({
			userId: "u-log-admin",
			userName: "admin",
			actionType: "CREATE",
			entityType: "PRODUCT",
		});
		expect(typeof created?.createdAt).toBe("string");
		expect(JSON.parse(String(created?.details))).toEqual({
			name: "Logged Item",
		});
		const login = rows.find(
			(r) => r.actionType === "LOGIN_SUCCESS" && r.userId === "u-log-admin",
		);
		expect(login).toMatchObject({ entityType: "USER", details: null });
	});

	it("does not fail the request when the activity insert fails", async () => {
		const db = (env as TestEnv).DB;
		await seedUser({
			id: "u-log-fail",
			email: "log-fail@example.com",
			password: "password123",
			role: "manager",
		});
		const cookie = await signIn("log-fail@example.com", "password123");
		await db
			.prepare("ALTER TABLE activity_logs RENAME TO activity_logs_off")
			.run();
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const res = await SELF.fetch("http://localhost:8787/api/v1/categories", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Cookie: cookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ name: "No Log Category" }),
			});
			expect(res.status).toBe(201);
			expect((await res.json<{ data: { name: string } }>()).data.name).toBe(
				"No Log Category",
			);
			// The insert really failed (and was only logged) before the table is restored.
			await vi.waitFor(() =>
				expect(errors).toHaveBeenCalledWith(
					expect.stringContaining("activity_log_failed"),
				),
			);
			expect(String(errors.mock.calls)).not.toContain("No Log Category");
		} finally {
			errors.mockRestore();
			await db
				.prepare("ALTER TABLE activity_logs_off RENAME TO activity_logs")
				.run();
		}
	});
	it("PATCH products keeps omitted fields and customers validate email (zod 4)", async () => {
		const db = (env as TestEnv).DB;
		await seedUser({
			id: "mgr-patch-1",
			email: "mgr-patch@example.com",
			password: "password123",
			role: "manager",
		});
		await db
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('prod-patch', 'Old', 100, 50, 7)",
			)
			.run();
		const cookie = await signIn("mgr-patch@example.com", "password123");
		const headers = {
			"Content-Type": "application/json",
			Cookie: cookie,
			Origin: "http://localhost:5173",
		};
		const patch = await SELF.fetch(
			"http://localhost:8787/api/v1/products/prod-patch",
			{ method: "PATCH", headers, body: JSON.stringify({ name: "New" }) },
		);
		expect(patch.status).toBe(200);
		const row = await db
			.prepare(
				"SELECT name, cost_price, stock FROM products WHERE id = 'prod-patch'",
			)
			.first();
		expect(row).toEqual({ name: "New", cost_price: 50, stock: 7 });

		const badEmail = await SELF.fetch(
			"http://localhost:8787/api/v1/customers",
			{
				method: "POST",
				headers,
				body: JSON.stringify({ name: "A", email: "not-an-email" }),
			},
		);
		expect(badEmail.status).toBe(400);
		const badJson = (await badEmail.json()) as {
			success: boolean;
			details: { fieldErrors: { email?: string[] } };
		};
		expect(badJson.success).toBe(false);
		expect(badJson.details.fieldErrors.email).toBeDefined();
	});

	it("checkout: multi-line order with options snapshots price/cost/shift, rolls back on short stock, pays with change", async () => {
		const db = (env as TestEnv).DB;
		const ins = (id: string, price: number, cost: number, stock: number) =>
			db
				.prepare(
					"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, ?, ?, ?)",
				)
				.bind(id, id, price, cost, stock)
				.run();
		await ins("co-a", 10000, 4000, 5);
		await ins("co-b", 20000, 7000, 1);
		await db
			.prepare(
				"INSERT INTO product_options (id, product_id, name, additional_price) VALUES ('co-opt', 'co-a', 'Large', 3000)",
			)
			.run();
		await db
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Cash')",
			)
			.run();
		await seedUser({
			id: "u-co",
			email: "co@example.com",
			password: "password123",
			role: "cashier",
		});
		await db
			.prepare(
				"INSERT INTO shifts (id, user_id, status) VALUES ('co-shift', 'u-co', 'open')",
			)
			.run();
		const cookie = await signIn("co@example.com", "password123");
		const post = (path: string, key: string, body: unknown) =>
			SELF.fetch(`http://localhost:8787/api/v1${path}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": key,
					Cookie: cookie,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify(body),
			});
		const stock = async (id: string) =>
			(
				await db
					.prepare("SELECT stock FROM products WHERE id = ?")
					.bind(id)
					.first<{ stock: number }>()
			)?.stock;

		// unknown option, or option of another product: 400, nothing written
		expect(
			(
				await post("/orders", "co-bad-opt", {
					items: [{ productId: "co-b", quantity: 1, optionIds: ["co-opt"] }],
				})
			).status,
		).toBe(400);
		expect(
			(
				await post("/orders", "co-no-opt", {
					items: [{ productId: "co-a", quantity: 1, optionIds: ["nope"] }],
				})
			).status,
		).toBe(400);

		// second line short on stock: 409, first line not deducted
		expect(
			(
				await post("/orders", "co-short", {
					items: [
						{ productId: "co-a", quantity: 1 },
						{ productId: "co-b", quantity: 2 },
					],
				})
			).status,
		).toBe(409);
		expect(await stock("co-a")).toBe(5);

		const res = await post("/orders", "co-ok", {
			type: "take_away",
			items: [
				{ productId: "co-a", quantity: 2, optionIds: ["co-opt"] },
				{ productId: "co-b", quantity: 1 },
			],
		});
		expect(res.status).toBe(201);
		const order = (
			await res.json<{
				data: {
					id: string;
					grossTotal: number;
					shiftId: string;
					status: string;
				};
			}>()
		).data;
		expect(order.status).toBe("open");
		expect(order.grossTotal).toBe(2 * 13000 + 20000);
		expect(order.shiftId).toBe("co-shift");
		expect(await stock("co-a")).toBe(3);
		expect(await stock("co-b")).toBe(0);
		const items = await db
			.prepare(
				"SELECT product_id, price_at_sale, cost_price_at_sale FROM order_items WHERE order_id = ? ORDER BY product_id",
			)
			.bind(order.id)
			.all<{
				product_id: string;
				price_at_sale: number;
				cost_price_at_sale: number;
			}>();
		expect(items.results).toEqual([
			{ product_id: "co-a", price_at_sale: 13000, cost_price_at_sale: 4000 },
			{ product_id: "co-b", price_at_sale: 20000, cost_price_at_sale: 7000 },
		]);
		const opts = await db
			.prepare("SELECT COUNT(*) AS n FROM order_item_options")
			.first<{ n: number }>();
		expect(opts?.n).toBe(1);
		const hist = await db
			.prepare(
				"SELECT COUNT(*) AS n FROM stock_history WHERE reason LIKE 'Order ORD-%' AND product_id IN ('co-a','co-b')",
			)
			.first<{ n: number }>();
		expect(hist?.n).toBe(2);

		// pay: unknown 404, short cash 400 (stays open), exact change, then 400 once paid
		expect((await post("/orders/nope/pay/manual", "co-p0", {})).status).toBe(
			404,
		);
		expect(
			(
				await post(`/orders/${order.id}/pay/manual`, "co-p1", {
					cashReceived: 100,
				})
			).status,
		).toBe(400);
		const paid = await post(`/orders/${order.id}/pay/manual`, "co-p2", {
			cashReceived: 50000,
		});
		expect(paid.status).toBe(200);
		const p = (
			await paid.json<{
				data: { status: string; cashReceived: number; changeDue: number };
			}>()
		).data;
		expect(p).toMatchObject({
			status: "paid",
			cashReceived: 50000,
			changeDue: 4000,
		});
		expect(
			(await post(`/orders/${order.id}/pay/manual`, "co-p3", {})).status,
		).toBe(400);

		// no cashReceived: defaults to net total, change 0
		await ins("co-c", 5000, 1000, 5);
		const o2 = (
			await (
				await post("/orders", "co-o2", {
					items: [{ productId: "co-c", quantity: 1 }],
				})
			).json<{ data: { id: string } }>()
		).data;
		const paid2 = (
			await (
				await post(`/orders/${o2.id}/pay/manual`, "co-p4", {})
			).json<{
				data: { cashReceived: number; changeDue: number };
			}>()
		).data;
		expect(paid2).toMatchObject({ cashReceived: 5000, changeDue: 0 });
	});
});
