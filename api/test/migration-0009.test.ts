/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

// Pinned to 0009 (not "latest") so it keeps proving #493 after newer migrations land.
type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0009_shifts_one_open_per_user";

const user = (id: string) =>
	db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, 'cashier', 1, 1, 1)",
		)
		.bind(id, id, `${id}@example.com`);
const shift = (id: string, userId: string, status: string) =>
	db()
		.prepare("INSERT INTO shifts (id, user_id, status) VALUES (?, ?, ?)")
		.bind(id, userId, status);
const count = async () =>
	(
		await db()
			.prepare("SELECT count(*) AS n FROM shifts")
			.first<{ n: number }>()
	)?.n;

describe("SHF-N09 migration 0009 over data (#493)", () => {
	let all: TestEnv["TEST_MIGRATIONS"] = [];
	let idx = 0;

	beforeAll(async () => {
		all = (env as TestEnv).TEST_MIGRATIONS;
		expect(journal.entries.map((e) => e.tag)).toContain(TAG);
		idx = all.findIndex((m) => m.name.includes(TAG));
		expect(idx).toBeGreaterThan(0);
		await applyD1Migrations(db(), all.slice(0, idx));
	});

	it("fails and changes nothing when a user already has two open shifts", async () => {
		await db().batch([
			user("dup"),
			shift("d1", "dup", "open"),
			shift("d2", "dup", "open"),
		]);
		await expect(
			applyD1Migrations(db(), all.slice(idx, idx + 1)),
		).rejects.toThrow(/UNIQUE constraint failed: shifts\.user_id/);
		expect(await count()).toBe(2);
	});

	it("applies over clean data, keeps every row, then enforces one open shift per user", async () => {
		await db().batch([
			user("dup"),
			user("ok"),
			shift("d1", "dup", "open"),
			shift("c1", "dup", "closed"),
			shift("c2", "dup", "closed"),
			shift("o1", "ok", "open"),
		]);
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
		expect(await count()).toBe(4);
		await expect(shift("o2", "ok", "open").run()).rejects.toThrow(
			/UNIQUE constraint failed: shifts\.user_id/,
		);
		await shift("c3", "ok", "closed").run();
		await db().prepare("UPDATE shifts SET status='closed' WHERE id='o1'").run();
		await shift("o3", "ok", "open").run();
		expect(await count()).toBe(6);
	});
});
