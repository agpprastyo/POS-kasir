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

// #581: every domain query carries `workspace_id = ?` first; the composite indexes must win over the
// workspace-only unique indexes (uq_orders_workspace_order_number, uq_products_ws_sku) and avoid a sort.
// SQL mirrors the routes: reports.ts (/sales, /dashboard-summary, /low-stock) and products.ts (/, /trash).
const workspaceCases: [string, string, string][] = [
	[
		"/reports/sales and dashboard-summary: paid orders by created_at",
		"SELECT * FROM orders WHERE workspace_id = ? AND status = ? ORDER BY created_at, orders.rowid",
		"idx_orders_ws_status_created_at \\(workspace_id=\\? AND status=\\?\\)",
	],
	[
		"/reports/* range by status",
		"SELECT count(*) FROM orders WHERE workspace_id = ? AND status IN (?, ?, ?)",
		"idx_orders_ws_status_created_at \\(workspace_id=\\? AND status=\\?\\)",
	],
	[
		"/products: active products",
		"SELECT * FROM products WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY products.rowid",
		"idx_products_ws_deleted_at \\(workspace_id=\\? AND deleted_at=\\?\\)",
	],
	[
		"/products/trash: deleted products",
		"SELECT * FROM products WHERE workspace_id = ? AND deleted_at IS NOT NULL ORDER BY products.rowid",
		"idx_products_ws_deleted_at \\(workspace_id=\\? AND deleted_at>\\?\\)",
	],
	[
		"/reports/low-stock",
		"SELECT * FROM products WHERE workspace_id = ? AND deleted_at IS NULL AND stock <= ? ORDER BY products.rowid",
		"idx_products_ws_deleted_at \\(workspace_id=\\? AND deleted_at=\\?\\)",
	],
];

describe("EXPLAIN QUERY PLAN uses indexes (#360)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	});

	for (const [name, sql, index] of cases) {
		it(`${name}: SEARCH USING (COVERING )?INDEX ${index}`, async () => {
			const p = await plan(sql);
			expect(p).toMatch(
				new RegExp(`SEARCH .*USING (COVERING )?INDEX ${index}`),
			);
			expect(p).not.toMatch(/\bSCAN\b/);
		});
	}

	for (const [name, sql, index] of workspaceCases) {
		it(`${name}: uses the composite index`, async () => {
			const p = await plan(sql);
			expect(p).toMatch(
				new RegExp(`SEARCH .*USING (COVERING )?INDEX ${index}`),
			);
			expect(p).not.toMatch(/\bSCAN\b/);
		});
	}
});
