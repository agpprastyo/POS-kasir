/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

// Pinned to 0012 so it keeps proving #540 after newer migrations land.
type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0012_workspace_members";
const members = async (userId: string) =>
	(
		await db()
			.prepare(
				"SELECT workspace_id, role_id FROM workspace_members WHERE user_id = ? ORDER BY workspace_id",
			)
			.bind(userId)
			.all<{ workspace_id: string; role_id: string }>()
	).results;
const addUser = (id: string, roleId: string) =>
	db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, created_at, updated_at) VALUES (?, ?, ?, 1, 'x', ?, 1, 1)",
		)
		.bind(id, id, `${id}@example.com`, roleId)
		.run();

describe("AUTH-P39 migration 0012 over data (#540)", () => {
	beforeAll(async () => {
		const all = (env as TestEnv).TEST_MIGRATIONS;
		expect(journal.entries.map((e) => e.tag)).toContain(TAG);
		const idx = all.findIndex((m) => m.name.includes(TAG));
		expect(idx).toBeGreaterThan(0);
		await applyD1Migrations(db(), all.slice(0, idx));
		await addUser("old-admin", "role-super-admin");
		await addUser("old-cashier", "role-cashier");
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
	});

	it("backfills slug and makes every existing user a member of default with their role", async () => {
		const ws = await db().prepare("SELECT id, slug FROM workspaces").all();
		expect(ws.results).toEqual([{ id: "default", slug: "default" }]);
		expect(await members("old-admin")).toEqual([
			{ workspace_id: "default", role_id: "role-super-admin" },
		]);
		expect(await members("old-cashier")).toEqual([
			{ workspace_id: "default", role_id: "role-cashier" },
		]);
	});

	it("session.active_workspace_id is nullable and empty for existing sessions", async () => {
		const col = await db()
			.prepare(
				"SELECT \"notnull\" AS nn FROM pragma_table_info('session') WHERE name = 'active_workspace_id'",
			)
			.first<{ nn: number }>();
		expect(col).toEqual({ nn: 0 });
	});

	it("rejects a second membership row and a second workspace without its own slug", async () => {
		await expect(
			db()
				.prepare(
					"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('default', 'old-admin', 'role-cashier')",
				)
				.run(),
		).rejects.toThrow(/UNIQUE/);
		await db()
			.prepare(
				"INSERT INTO workspaces (id, name, slug) VALUES ('w2', 'W2', 'w2')",
			)
			.run();
		await expect(
			db()
				.prepare("INSERT INTO workspaces (id, name) VALUES ('w3', 'W3')")
				.run(),
		).rejects.toThrow(/slug is required/);
		await expect(
			db()
				.prepare(
					"INSERT INTO workspaces (id, name, slug) VALUES ('w4', 'W4', 'w2')",
				)
				.run(),
		).rejects.toThrow(/UNIQUE/);
	});

	it("trigger: a new user joins default with their role_id (raw writers like create-admin.mjs)", async () => {
		await addUser("new-user", "role-cashier");
		expect(await members("new-user")).toEqual([
			{ workspace_id: "default", role_id: "role-cashier" },
		]);
	});

	it("trigger: changing role_id updates only the default membership", async () => {
		await db()
			.prepare(
				"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('w2', 'old-cashier', 'role-w2')",
			)
			.run();
		await db()
			.prepare(
				"UPDATE user SET role_id = 'role-super-admin' WHERE id = 'old-cashier'",
			)
			.run();
		expect(await members("old-cashier")).toEqual([
			{ workspace_id: "default", role_id: "role-super-admin" },
			{ workspace_id: "w2", role_id: "role-w2" },
		]);
	});

	it("deleting a user removes all their memberships (FK cascade)", async () => {
		await db().prepare("DELETE FROM user WHERE id = 'old-cashier'").run();
		expect(await members("old-cashier")).toEqual([]);
	});
});
