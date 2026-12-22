/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

// Pinned to 0011 (not "latest") so it keeps proving #539 after newer migrations land.
type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0011_workspaces";
const TABLES = [
	"roles",
	"categories",
	"products",
	"product_options",
	"stock_history",
	"payment_methods",
	"cancellation_reasons",
	"promotions",
	"customers",
	"shifts",
	"cash_transactions",
	"orders",
	"order_items",
	"order_item_options",
	"idempotency_keys",
	"settings",
	"activity_logs",
];
const one = async <T>(sql: string, ...b: unknown[]) =>
	db()
		.prepare(sql)
		.bind(...b)
		.first<T>();

describe("WS-P01 migration 0011 over data (#539)", () => {
	beforeAll(async () => {
		const all = (env as TestEnv).TEST_MIGRATIONS;
		expect(journal.entries.map((e) => e.tag)).toContain(TAG);
		const idx = all.findIndex((m) => m.name.includes(TAG));
		expect(idx).toBeGreaterThan(0);
		await applyD1Migrations(db(), all.slice(0, idx));
		await db().batch([
			db().prepare(
				"INSERT INTO settings (key, value) VALUES ('branding', '{}')",
			),
			db().prepare(
				"INSERT INTO idempotency_keys (user_id, route, key, status, created_at) VALUES ('u', '/r', 'k', 'done', 1)",
			),
			db().prepare("INSERT INTO categories (name) VALUES ('Food')"),
		]);
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
	});

	it("seeds the default workspace", async () => {
		expect(await one("SELECT id FROM workspaces")).toEqual({ id: "default" });
	});

	it("adds workspace_id TEXT NOT NULL DEFAULT 'default' to all 17 domain tables", async () => {
		for (const t of TABLES) {
			const col = await one<{
				type: string;
				notnull: number;
				dflt_value: string;
			}>(
				`SELECT type, "notnull", dflt_value FROM pragma_table_info('${t}') WHERE name = 'workspace_id'`,
			);
			expect(col, t).toEqual({
				type: "TEXT",
				notnull: 1,
				dflt_value: "'default'",
			});
		}
	});

	it("backfills existing rows, including rebuilt settings and idempotency_keys", async () => {
		for (const t of ["settings", "idempotency_keys", "categories"])
			expect(
				(await one<{ w: string }>(`SELECT workspace_id AS w FROM ${t}`))?.w,
				t,
			).toBe("default");
	});

	it("scopes uniqueness per workspace", async () => {
		const ins = (w: string) =>
			db()
				.prepare(
					"INSERT INTO categories (workspace_id, name) VALUES (?, 'Food')",
				)
				.bind(w);
		await expect(ins("default").run()).rejects.toThrow(
			/UNIQUE constraint failed/,
		);
		await ins("other").run();
		const set = (w: string) =>
			db()
				.prepare(
					"INSERT INTO settings (workspace_id, key, value) VALUES (?, 'branding', '{}')",
				)
				.bind(w);
		await expect(set("default").run()).rejects.toThrow(
			/UNIQUE constraint failed/,
		);
		await set("other").run();
	});
});
