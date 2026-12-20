/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

// Pinned to 0008 (not "latest") so it keeps proving #359/#360/#361 after newer migrations land.
type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0008_indexes_cost_int";

const indexTable = async (name: string) =>
	(
		await db()
			.prepare(
				"SELECT tbl_name FROM sqlite_master WHERE type='index' AND name=?",
			)
			.bind(name)
			.first<{ tbl_name: string }>()
	)?.tbl_name;

describe("PROD-P15 migration 0008 over data (#359 #360 #361)", () => {
	let before: string | undefined;
	let beforeProducts = 0;
	let beforeItems = 0;

	beforeAll(async () => {
		const all = (env as TestEnv).TEST_MIGRATIONS;
		expect(journal.entries.map((e) => e.tag)).toContain(TAG);
		const idx = all.findIndex((m) => m.name.includes(TAG));
		expect(idx).toBeGreaterThan(0);
		await applyD1Migrations(db(), all.slice(0, idx));
		// 0001 created idx_products_deleted_at three times (IF NOT EXISTS): the first
		// statement won, so on every existing DB it sits on product_options.
		before = await indexTable("idx_products_deleted_at");
		await db().batch([
			db().prepare(
				"INSERT INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			),
			db().prepare("INSERT INTO categories (id, name) VALUES (1, 'Minuman')"),
			db().prepare(
				"INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at) VALUES ('u1', 'K', 'k@example.com', 1, 'cashier', 1, 1, 1)",
			),
			db().prepare(
				"INSERT INTO products (id, name, category_id, price, cost_price, stock) VALUES ('p-int', 'Int', 1, 18000, 9000, 1), ('p-down', 'Down', 1, 100, 2500.4, 1), ('p-half', 'Half', 1, 100, 2500.5, 1), ('p-zero', 'Zero', 1, 100, 0, 1), ('p-big', 'Big', 1, 100, 1234567890.5, 1)",
			),
			db().prepare(
				"INSERT INTO orders (id, order_number, user_id, status, gross_total, net_total) VALUES ('o1', 'W359-1', 'u1', 'paid', 36400, 36400)",
			),
			db().prepare(
				"INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price_at_sale, cost_price_at_sale, subtotal, net_subtotal) VALUES ('i-int', 'o1', 'p-int', 'Int', 2, 18000, 9000, 36000, 36000), ('i-down', 'o1', 'p-down', 'Down', 3, 100, 2500.4, 300, 300), ('i-half', 'o1', 'p-half', 'Half', 1, 100, 2500.5, 100, 100)",
			),
		]);
		beforeProducts = 5;
		beforeItems = 3;
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
	});

	it("starts from the broken state: products index lives on product_options", () => {
		expect(before).toBe("product_options");
	});

	it("gives each soft-delete index its own name and table", async () => {
		expect(await indexTable("idx_products_deleted_at")).toBe("products");
		expect(await indexTable("idx_product_options_deleted_at")).toBe(
			"product_options",
		);
		expect(await indexTable("idx_promotions_deleted_at")).toBe("promotions");
	});

	it("creates the #360 indexes", async () => {
		const want: Record<string, string> = {
			idx_orders_shift_id: "orders",
			idx_cash_transactions_shift_id: "cash_transactions",
			idx_product_options_product_id: "product_options",
			idx_activity_logs_entity: "activity_logs",
			idx_activity_logs_created_at: "activity_logs",
			idx_session_user_id: "session",
			idx_account_user_id: "account",
			idx_idempotency_keys_created_at: "idempotency_keys",
		};
		for (const [name, table] of Object.entries(want))
			expect(await indexTable(name), name).toBe(table);
		const names = await db()
			.prepare("SELECT name FROM sqlite_master WHERE type='index'")
			.all<{ name: string }>();
		const list = names.results.map((r) => r.name);
		expect(new Set(list).size).toBe(list.length);
	});

	it("rounds cost to integer (half away from zero), keeps ints and rows", async () => {
		const rows = await db()
			.prepare(
				"SELECT id, cost_price AS c, typeof(cost_price) AS t FROM products ORDER BY id",
			)
			.all<{ id: string; c: number; t: string }>();
		expect(rows.results).toEqual([
			{ id: "p-big", c: 1234567891, t: "integer" },
			{ id: "p-down", c: 2500, t: "integer" },
			{ id: "p-half", c: 2501, t: "integer" },
			{ id: "p-int", c: 9000, t: "integer" },
			{ id: "p-zero", c: 0, t: "integer" },
		]);
		expect(rows.results).toHaveLength(beforeProducts);
		const items = await db()
			.prepare(
				"SELECT id, cost_price_at_sale AS c, typeof(cost_price_at_sale) AS t FROM order_items ORDER BY id",
			)
			.all<{ id: string; c: number; t: string }>();
		expect(items.results).toEqual([
			{ id: "i-down", c: 2500, t: "integer" },
			{ id: "i-half", c: 2501, t: "integer" },
			{ id: "i-int", c: 9000, t: "integer" },
		]);
		expect(items.results).toHaveLength(beforeItems);
	});

	it("keeps COGS SUM an exact integer", async () => {
		const row = await db()
			.prepare(
				"SELECT SUM(quantity * cost_price_at_sale) AS cogs, typeof(SUM(quantity * cost_price_at_sale)) AS t FROM order_items",
			)
			.first<{ cogs: number; t: string }>();
		expect(row).toEqual({ cogs: 2 * 9000 + 3 * 2500 + 2501, t: "integer" });
	});

	it("keeps FK enforcement on with no violations and still new inserts work", async () => {
		expect(
			(
				await db()
					.prepare("PRAGMA foreign_keys")
					.first<{ foreign_keys: number }>()
			)?.foreign_keys,
		).toBe(1);
		expect(
			(await db().prepare("PRAGMA foreign_key_check").all()).results,
		).toEqual([]);
		await expect(
			db()
				.prepare(
					"INSERT INTO order_items (id, order_id, product_id, product_name, price_at_sale, subtotal, net_subtotal) VALUES ('bad', 'o1', 'nope', 'x', 1, 1, 1)",
				)
				.run(),
		).rejects.toThrow();
		await db()
			.prepare(
				"INSERT INTO products (id, name, price) VALUES ('p-new', 'New', 1)",
			)
			.run();
		expect(
			(
				await db()
					.prepare("SELECT cost_price FROM products WHERE id='p-new'")
					.first<{ cost_price: number }>()
			)?.cost_price,
		).toBe(0);
	});

	it("is idempotent for the index statements (existing DB re-run)", async () => {
		const sql = (
			await import("../drizzle/0008_indexes_cost_int.sql?raw")
		).default
			.split("--> statement-breakpoint")
			.map((p) => p.replace(/^--.*$/gm, "").trim())
			.filter((p) => p.startsWith("CREATE INDEX IF NOT EXISTS"));
		expect(sql).toHaveLength(11);
		for (let i = 0; i < 2; i++)
			for (const s of sql) await db().prepare(s).run();
		expect(await indexTable("idx_products_deleted_at")).toBe("products");
	});
});
