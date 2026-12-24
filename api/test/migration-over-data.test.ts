/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions } from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";
import { PASSWORD, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;

// Seed users carry the legacy `role` text plus `role_id`; 0014 (#357) drops `role`.
const SEED = {
	categoryId: 9001,
	paymentMethodId: 9002,
	ts: 1760000000000,
};

let latestTag = "";
let latestName = "";
let fkEnforcedDuringMigration = 0;

async function countWhere(sql: string, ...binds: unknown[]): Promise<number> {
	const row = await db()
		.prepare(sql)
		.bind(...binds)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

describe("latest migration over existing data (#339)", () => {
	beforeAll(async () => {
		const all = (env as TestEnv).TEST_MIGRATIONS;
		const entries = [...journal.entries].sort((a, b) => a.idx - b.idx);
		// Pinned to 0014 (the seed below uses the legacy `role` column it drops); later migrations (0015) are applied on top.
		latestTag = "0014_drop_user_role";
		expect(entries.map((e) => e.tag)).toContain(latestTag);
		const idx = all.findIndex((m) => m.name.includes(latestTag));
		// ponytail: fail loudly if there is no prior migration to seed against;
		// a single-migration repo would need a different seed strategy.
		expect(latestTag).toMatch(/^\d{4}_/);
		expect(idx).toBeGreaterThan(0);
		latestName = all[idx]?.name ?? "";

		await applyD1Migrations(db(), all.slice(0, idx));
		// Production D1 always enforces FKs: capture the pragma on the same
		// connection that applies the latest migration over the seed below.
		const pragma = await db()
			.prepare("PRAGMA foreign_keys")
			.first<{ foreign_keys: number }>();
		fkEnforcedDuringMigration = pragma?.foreign_keys ?? 0;
		const pwHash = await hashPassword(PASSWORD);
		await db().batch([
			db()
				.prepare("INSERT INTO payment_methods (id, name) VALUES (?, ?)")
				.bind(SEED.paymentMethodId, "Tunai W339"),
			db()
				.prepare(
					"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, 1, ?, ?)",
				)
				.bind(
					"w339-cashier",
					"Kasir W339",
					"cashier-w339@example.com",
					"cashier",
					"role-cashier",
					SEED.ts,
					SEED.ts,
				),
			db()
				.prepare(
					"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, 1, ?, ?)",
				)
				.bind(
					"w339-manager",
					"Manager W339",
					"manager-w339@example.com",
					"manager",
					"role-manager",
					SEED.ts,
					SEED.ts,
				),
			// role_id has no FK (0007): a dangling one must be re-mapped from the legacy name by 0014
			db()
				.prepare(
					"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, 1, ?, ?)",
				)
				.bind(
					"w357-dangling",
					"Dangling W357",
					"dangling-w357@example.com",
					"manager",
					"role-gone",
					SEED.ts,
					SEED.ts,
				),
			...[
				["w357-orph-sa", "super_admin"],
				["w357-orph-ad", "admin"],
				["w357-orph-wd", "weird"],
			].map(([id, legacy]) =>
				db()
					.prepare(
						"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, 'role-gone', 1, ?, ?)",
					)
					.bind(id, id, `${id}@example.com`, legacy, SEED.ts, SEED.ts),
			),
			db()
				.prepare(
					"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
				)
				.bind(
					"w357-acc-m",
					"w339-manager",
					"w339-manager",
					pwHash,
					SEED.ts,
					SEED.ts,
				),
			db()
				.prepare(
					"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
				)
				.bind(
					"w357-acc-d",
					"w357-dangling",
					"w357-dangling",
					pwHash,
					SEED.ts,
					SEED.ts,
				),
			db()
				.prepare("INSERT INTO categories (id, name) VALUES (?, ?)")
				.bind(SEED.categoryId, "Minuman W339"),
			db()
				.prepare(
					"INSERT INTO products (id, name, category_id, price, cost_price, stock) VALUES (?, ?, ?, ?, ?, ?)",
				)
				.bind("w339-prod", "Kopi W339", SEED.categoryId, 18000, 9000, 7),
			db()
				.prepare(
					"INSERT INTO shifts (id, user_id, starting_cash, status) VALUES (?, ?, ?, ?)",
				)
				.bind("w339-shift", "w339-cashier", 50000, "open"),
			db()
				.prepare(
					"INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)",
				)
				.bind(
					"w339-session",
					9999999999,
					"w339-tok",
					SEED.ts,
					SEED.ts,
					"w339-manager",
				),
			db()
				.prepare("INSERT INTO settings (key, value) VALUES (?, ?)")
				.bind("w339_store_name", "Toko W339"),
			db()
				.prepare(
					"INSERT INTO orders (id, order_number, user_id, shift_id, type, status, gross_total, discount_amount, net_total, payment_method_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(
					"w339-order",
					"W339-001",
					"w339-cashier",
					"w339-shift",
					"dine_in",
					"paid",
					36000,
					0,
					36000,
					SEED.paymentMethodId,
				),
			db()
				.prepare(
					"INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price_at_sale, cost_price_at_sale, subtotal, discount_amount, net_subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(
					"w339-item",
					"w339-order",
					"w339-prod",
					"Kopi W339",
					2,
					18000,
					9000,
					36000,
					0,
					36000,
				),
		]);
		await applyD1Migrations(db(), all.slice(idx));
	});

	it("records the latest migration as applied", async () => {
		const rows = await db()
			.prepare("SELECT name FROM d1_migrations")
			.all<{ name: string }>();
		expect(rows.results.map((r) => r.name)).toContain(latestName);
		expect(latestName).toContain(latestTag);
	});

	it("applied the latest migration with foreign_keys ON (as production D1) (#394)", async () => {
		expect(fkEnforcedDuringMigration).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM session WHERE id = 'w339-session'",
			),
		).toBe(1);
	});

	it("keeps every seeded row after the latest migration", async () => {
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM user WHERE id IN ('w339-cashier', 'w339-manager')",
			),
		).toBe(2);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM categories WHERE id = ?",
				SEED.categoryId,
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM products WHERE id = 'w339-prod'",
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM payment_methods WHERE id = ?",
				SEED.paymentMethodId,
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM shifts WHERE id = 'w339-shift'",
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM settings WHERE key = 'w339_store_name'",
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM orders WHERE id = 'w339-order'",
			),
		).toBe(1);
		expect(
			await countWhere(
				"SELECT COUNT(*) AS n FROM order_items WHERE id = 'w339-item'",
			),
		).toBe(1);
	});

	it("keeps key seeded values after the latest migration", async () => {
		const cashier = await db()
			.prepare("SELECT email, role_id FROM user WHERE id = 'w339-cashier'")
			.first<{ email: string; role_id: string }>();
		expect(cashier).toEqual({
			email: "cashier-w339@example.com",
			role_id: "role-cashier",
		});
		const product = await db()
			.prepare(
				"SELECT price, stock, category_id FROM products WHERE id = 'w339-prod'",
			)
			.first<{ price: number; stock: number; category_id: number }>();
		expect(product).toEqual({
			price: 18000,
			stock: 7,
			category_id: SEED.categoryId,
		});
		const order = await db()
			.prepare("SELECT status, net_total FROM orders WHERE id = 'w339-order'")
			.first<{ status: string; net_total: number }>();
		expect(order).toEqual({ status: "paid", net_total: 36000 });
		const item = await db()
			.prepare(
				"SELECT quantity, net_subtotal FROM order_items WHERE id = 'w339-item'",
			)
			.first<{ quantity: number; net_subtotal: number }>();
		expect(item).toEqual({ quantity: 2, net_subtotal: 36000 });
		const setting = await db()
			.prepare("SELECT value FROM settings WHERE key = 'w339_store_name'")
			.first<{ value: string }>();
		expect(setting?.value).toBe("Toko W339");
		const shift = await db()
			.prepare(
				"SELECT starting_cash, status FROM shifts WHERE id = 'w339-shift'",
			)
			.first<{ starting_cash: number; status: string }>();
		expect(shift).toEqual({ starting_cash: 50000, status: "open" });
	});

	// ponytail: D1's authorizer rejects PRAGMA table_info/pragma_table_info
	// (SQLITE_AUTH), so NOT NULL is proven by the rejected insert below
	// instead of introspecting every table.
	// PNTC: AUTH-P50 AUTH-P51
	it("AUTH-P50 drops user.role and keeps role_id + default workspace membership", async () => {
		const cols = await db()
			.prepare("SELECT name FROM pragma_table_info('user')")
			.all<{ name: string }>();
		expect(cols.results.map((c) => c.name)).not.toContain("role");
		expect(cols.results.map((c) => c.name)).toContain("role_id");
		const rows = await db()
			.prepare(
				"SELECT u.id, u.role_id, m.role_id AS member_role FROM user u JOIN workspace_members m ON m.user_id = u.id AND m.workspace_id = 'default' WHERE u.id IN ('w339-cashier', 'w339-manager', 'w357-dangling') ORDER BY u.id",
			)
			.all();
		expect(rows.results).toEqual([
			{
				id: "w339-cashier",
				role_id: "role-cashier",
				member_role: "role-cashier",
			},
			{
				id: "w339-manager",
				role_id: "role-manager",
				member_role: "role-manager",
			},
			{
				id: "w357-dangling",
				role_id: "role-manager",
				member_role: "role-manager",
			},
		]);
	});

	it("AUTH-P50 orphan role_id is re-mapped from the legacy role name (unknown falls back to cashier)", async () => {
		const rows = await db()
			.prepare(
				"SELECT id, role_id FROM user WHERE id LIKE 'w357-orph-%' ORDER BY id",
			)
			.all();
		expect(rows.results).toEqual([
			{ id: "w357-orph-ad", role_id: "role-admin" },
			{ id: "w357-orph-sa", role_id: "role-super-admin" },
			{ id: "w357-orph-wd", role_id: "role-cashier" },
		]);
	});

	it("AUTH-P51 users with a legacy role still sign in with the same role name and permissions", async () => {
		for (const id of ["w339-manager", "w357-dangling"]) {
			const res = await SELF.fetch("http://localhost:8787/api/v1/me", {
				headers: {
					Cookie: await signInCookie(
						`${id === "w339-manager" ? "manager-w339" : "dangling-w357"}@example.com`,
					),
				},
			});
			expect(res.status).toBe(200);
			const { data } = (await res.json()) as {
				data: { role: string; roleId: string; permissions: string[] };
			};
			expect(data.role).toBe("manager");
			expect(data.roleId).toBe("role-manager");
			expect(data.permissions).toEqual(
				expect.arrayContaining(builtinRolePermissions.manager as string[]),
			);
		}
	});

	it("leaves no FK violations in any table", async () => {
		const fk = await db().prepare("PRAGMA foreign_key_check").all();
		expect(fk.results).toEqual([]);
	});

	it("still rejects NULL in a NOT NULL column and a dangling FK", async () => {
		await expect(
			db()
				.prepare(
					"INSERT INTO orders (id, order_number, net_total) VALUES ('w339-bad-order', NULL, 1)",
				)
				.run(),
		).rejects.toThrow();
		await expect(
			db()
				.prepare(
					"INSERT INTO order_items (id, order_id, product_id, product_name, price_at_sale, subtotal, net_subtotal) VALUES ('w339-bad-item', 'w339-missing-order', 'w339-prod', 'Kopi W339', 1, 1, 1)",
				)
				.run(),
		).rejects.toThrow();
	});
});
