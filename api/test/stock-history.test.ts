/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedManager(id: string) {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, 'manager', 'role-manager', 1, ?, ?)",
		)
		.bind(id, id, `${id}@example.com`, now, now)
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

describe("PATCH /products/:id stock_history", () => {
	let cookie = "";
	const patch = (id: string, body: unknown) =>
		SELF.fetch(`${API}/products/${id}`, {
			method: "PATCH",
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	const rows = async (id: string) =>
		(
			await db()
				.prepare(
					"SELECT change_amount, previous_stock, new_stock, user_id, reason FROM stock_history WHERE product_id = ?",
				)
				.bind(id)
				.all()
		).results;
	const seedProduct = (id: string, stock: number) =>
		db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, 1000, 500, ?)",
			)
			.bind(id, id, stock)
			.run();

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cookie = await seedManager("mgr-stk");
		await seedProduct("p-a", 17);
		await seedProduct("p-b", 17);
		await seedProduct("p-c", 17);
	});

	it("new stock writes exactly one row", async () => {
		const res = await patch("p-a", { stock: 27 });
		expect(res.status).toBe(200);
		expect(await rows("p-a")).toEqual([
			{
				change_amount: 10,
				previous_stock: 17,
				new_stock: 27,
				user_id: "mgr-stk",
				reason: "Manual adjustment",
			},
		]);
	});

	it("no stock in body writes none", async () => {
		const res = await patch("p-b", { name: "Renamed" });
		expect(res.status).toBe(200);
		expect(await rows("p-b")).toEqual([]);
	});

	it("unchanged stock writes none", async () => {
		const res = await patch("p-c", { stock: 17 });
		expect(res.status).toBe(200);
		expect(await rows("p-c")).toEqual([]);
	});

	it("missing product returns 404 and writes none", async () => {
		const res = await patch("nope", { stock: 5 });
		expect(res.status).toBe(404);
		expect(await rows("nope")).toEqual([]);
	});

	it("PROD-N20 trashed product returns 404, writes no row, keeps stock", async () => {
		await seedProduct("p-t", 17);
		await db()
			.prepare(
				"UPDATE products SET deleted_at = datetime('now') WHERE id = 'p-t'",
			)
			.run();
		expect((await patch("p-t", { stock: 5 })).status).toBe(404);
		expect(await rows("p-t")).toEqual([]);
		expect(
			(
				await db()
					.prepare("SELECT stock FROM products WHERE id = 'p-t'")
					.first()
			)?.stock,
		).toBe(17);
	});

	it("manual row created_at matches default format and sorts with default rows", async () => {
		await seedProduct("p-d", 5);
		expect((await patch("p-d", { stock: 9 })).status).toBe(200);
		await db()
			.prepare(
				"INSERT INTO stock_history (id, product_id, user_id, change_amount, previous_stock, new_stock, reason, created_at) VALUES ('sh-later', 'p-d', 'mgr-stk', -1, 9, 8, 'Order X', datetime('now', '+1 minute'))",
			)
			.run();
		const res = await SELF.fetch(`${API}/products/p-d/stock-history`, {
			headers: { Cookie: cookie },
		});
		const { data } = (await res.json()) as {
			data: { id: string; createdAt: string }[];
		};
		expect(data.map((r) => r.id)[0]).toBe("sh-later");
		expect(data.map((r) => r.createdAt)[1]).toMatch(
			/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/,
		);
	});
});
