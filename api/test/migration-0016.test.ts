/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { builtinRolePermissions, permissions } from "@lokakas/shared";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0016_customer_delete";
const canon = (p: string[]) => permissions.filter((k) => p.includes(k));

const insertRole = (id: string, ws: string, name: string, raw: string) =>
	db()
		.prepare(
			"INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES (?, ?, ?, ?, 0)",
		)
		.bind(id, ws, name, raw);
const read = async () =>
	new Map(
		(
			await db()
				.prepare("SELECT id, permissions FROM roles")
				.all<{ id: string; permissions: string }>()
		).results.map((r) => [r.id, r.permissions]),
	);

const UPD = ["product.read", "customer.read", "customer.update", "pos.use"];
// id -> [workspace, raw stored JSON]
const FIXTURES: Record<string, [string, string]> = {
	"r-upd": ["default", JSON.stringify(UPD)],
	"r-upd-b": ["ws-b", JSON.stringify(UPD)],
	"r-dup": [
		"default",
		JSON.stringify(["customer.update", "customer.update", "customer.read"]),
	],
	"r-has": [
		"default",
		JSON.stringify(["customer.read", "customer.update", "customer.delete"]),
	],
	"r-create": ["default", JSON.stringify(["customer.read", "customer.create"])],
	"r-delete-only": [
		"ws-b",
		JSON.stringify(["customer.read", "product.delete"]),
	],
	"r-empty": ["default", "[]"],
	"r-unsorted": [
		"ws-b",
		JSON.stringify(["pos.use", "customer.update", "report.view"]),
	],
	"r-junk": ["default", "not json"],
	"r-object": ["default", '{"customer.update":true}'],
};

describe("AUTH-P58 migration 0016 customer delete (#646)", () => {
	let all: TestEnv["TEST_MIGRATIONS"] = [];
	let idx = 0;
	let before = new Map<string, string>();
	let after = new Map<string, string>();

	beforeAll(async () => {
		all = (env as TestEnv).TEST_MIGRATIONS;
		expect(journal.entries.map((e) => e.tag)).toContain(TAG);
		idx = all.findIndex((m) => m.name.includes(TAG));
		expect(idx).toBeGreaterThan(0);
		await applyD1Migrations(db(), all.slice(0, idx));
		await db()
			.prepare(
				"INSERT INTO workspaces (id, name, slug) VALUES ('ws-b', 'B', 'b')",
			)
			.run();
		await db().batch(
			Object.entries(FIXTURES).map(([id, [ws, raw]]) =>
				insertRole(id, ws, id, raw),
			),
		);
		before = await read();
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
		after = await read();
	});

	const got = (id: string) => JSON.parse(after.get(id) as string) as string[];

	it("keeps every role row", () => {
		expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
	});

	it("roles with customer.update (any workspace) gain customer.delete in canonical order", () => {
		expect(got("r-upd")).toEqual(canon([...UPD, "customer.delete"]));
		expect(got("r-upd-b")).toEqual(canon([...UPD, "customer.delete"]));
		expect(got("r-unsorted")).toEqual(
			canon(["pos.use", "customer.update", "customer.delete", "report.view"]),
		);
	});

	it("duplicates collapse", () => {
		expect(got("r-dup")).toEqual(
			canon(["customer.read", "customer.update", "customer.delete"]),
		);
	});

	it("roles without customer.update, empty roles and already-migrated roles are unchanged", () => {
		for (const id of ["r-create", "r-delete-only", "r-empty", "r-has"])
			expect(after.get(id), id).toBe(before.get(id));
	});

	it("malformed or non-array JSON is left unchanged", () => {
		expect(after.get("r-junk")).toBe("not json");
		expect(after.get("r-object")).toBe('{"customer.update":true}');
	});

	it("built-ins equal the new presets; super_admin keeps the full list", () => {
		// activity_log.export joined later (#899); this test stops at 0016
		expect(got("role-super-admin")).toEqual(
			permissions.filter((p) => p !== "activity_log.export"),
		);
		for (const n of ["admin", "manager", "cashier"])
			expect(got(`role-${n}`), n).toEqual(
				(builtinRolePermissions[n] as string[]).filter(
					(p) => p !== "activity_log.export",
				),
			);
	});

	it("re-running changes nothing", async () => {
		const sql = (all[idx] as { queries: string[] }).queries;
		for (const q of sql) await db().prepare(q).run();
		expect(await read()).toEqual(after);
	});
});
