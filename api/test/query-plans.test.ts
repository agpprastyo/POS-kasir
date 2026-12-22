/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;

const plan = async (sql: string): Promise<string> =>
	(
		await db()
			.prepare(`EXPLAIN QUERY PLAN ${sql}`)
			.bind(...Array(sql.split("?").length - 1).fill("x"))
			.all<{ detail: string }>()
	).results
		.map((r) => r.detail)
		.join("\n");

// #360: hot lookups must use an index, not a full scan.
const cases: [string, string, string][] = [
	[
		"orders.shift_id",
		"SELECT * FROM orders WHERE shift_id = ?",
		"idx_orders_shift_id",
	],
	[
		"cash_transactions.shift_id",
		"SELECT * FROM cash_transactions WHERE shift_id = ?",
		"idx_cash_transactions_shift_id",
	],
	[
		"product_options.product_id",
		"SELECT * FROM product_options WHERE product_id = ?",
		"idx_product_options_product_id",
	],
	[
		"activity_logs entity",
		"SELECT * FROM activity_logs WHERE entity_type = ? AND entity_id = ?",
		"idx_activity_logs_entity",
	],
	[
		"activity_logs.created_at",
		"SELECT * FROM activity_logs WHERE created_at >= ?",
		"idx_activity_logs_created_at",
	],
	[
		"idempotency_keys.created_at",
		"DELETE FROM idempotency_keys WHERE created_at < ?",
		"idx_idempotency_keys_ws_created_at",
	],
	[
		"session.user_id",
		"SELECT * FROM session WHERE user_id = ?",
		"idx_session_user_id",
	],
	[
		"account.user_id",
		"SELECT * FROM account WHERE user_id = ?",
		"idx_account_user_id",
	],
	[
		"products.deleted_at",
		"SELECT * FROM products WHERE deleted_at IS NULL",
		"idx_products_deleted_at",
	],
	[
		"promotions.deleted_at",
		"SELECT * FROM promotions WHERE deleted_at IS NULL",
		"idx_promotions_deleted_at",
	],
];

describe("EXPLAIN QUERY PLAN uses indexes (#360)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	});

	for (const [name, sql, index] of cases) {
		it(`${name}: SEARCH USING INDEX ${index}`, async () => {
			const p = await plan(sql);
			expect(p).toMatch(
				new RegExp(`SEARCH .*USING (COVERING )?INDEX ${index}`),
			);
			expect(p).not.toMatch(/\bSCAN\b/);
		});
	}
});
