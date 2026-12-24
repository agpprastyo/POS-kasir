/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import {
	builtinRolePermissions,
	normalizePermissions,
	type Permission,
	permissions,
} from "@pos-kasir/shared";
import { beforeAll, describe, expect, it } from "vitest";
import journal from "../drizzle/meta/_journal.json";

// Pinned to 0015 so it keeps proving #639 after newer migrations land.
type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const TAG = "0015_granular_permissions";

type Need = string | readonly string[] | "any";
// Every route gated by a changed permission: [route, old need, new need]. New needs mirror requirePermission() in api/src/routes/*.
const ROUTES: [string, Need, Need][] = [
	["POST /products", "product.write", "product.create"],
	["PATCH /products/:id", "product.write", "product.update"],
	["POST /products/:id/image", "product.write", "product.update"],
	["GET /products/:id/stock-history", "product.write", "product.update"],
	["POST /products/:id/options", "product.write", "product.update"],
	["DELETE /products/:id", "product.delete", "product.delete"],
	["GET /products/trash", "product.delete", "product.delete"],
	["POST /products/trash/:id/restore", "product.delete", "product.delete"],
	["POST /categories", "category.write", "category.create"],
	["GET /categories/:id", "category.write", "category.update"],
	["PUT /categories/:id", "category.write", "category.update"],
	["DELETE /categories/:id", "category.write", "category.delete"],
	["POST /customers", "customer.write", "customer.create"],
	["PUT /customers/:id", "customer.write", "customer.update"],
	["POST /promotions", "promotion.write", "promotion.create"],
	["PUT /promotions/:id", "promotion.write", "promotion.update"],
	["DELETE /promotions/:id", "promotion.write", "promotion.delete"],
	["GET /users", "user.view", "user.read"],
	["GET /users/:id", "user.view", "user.read"],
	["POST /users", "user.manage", "user.create"],
	["PUT /users/:id", "user.manage", "user.update"],
	["POST /users/:id/toggle-status", "user.manage", "user.update"],
	["DELETE /users/:id", "user.manage", "user.delete"],
	[
		"GET /roles",
		["role.manage", "user.manage"],
		["role.manage", "user.create", "user.update"],
	],
	["POST /roles", "role.manage", "role.manage"],
	["POST /orders/:id/refund", "order.refund", "order.refund"],
	["GET /reports/sales", "report.view", "report.view"],
	["PUT /settings/branding", "settings.manage", "settings.manage"],
	["GET /activity-logs", "activity_log.view", "activity_log.view"],
	// ungated today (every signed-in user): the new keys do not gate these yet (part 2), only the grants must exist
	["GET /products", "any", "any"],
	["POST /orders", "any", "any"],
];

const can = (perms: readonly string[], need: Need) =>
	need === "any" || [need].flat().some((p) => perms.includes(p));
const set = (...p: string[]) => [...p, "pos.use", "data.read"];

// Old single key -> exact new set the migration must produce (incl. implied read and the two always-granted keys).
const SINGLE: Record<string, string[]> = {
	"product.write": set("product.read", "product.create", "product.update"),
	"product.delete": set("product.read", "product.delete"),
	"category.write": set(
		"category.read",
		"category.create",
		"category.update",
		"category.delete",
	),
	"customer.write": set("customer.read", "customer.create", "customer.update"),
	"promotion.write": set(
		"promotion.read",
		"promotion.create",
		"promotion.update",
		"promotion.delete",
	),
	"user.view": set("user.read"),
	"user.manage": set("user.read", "user.create", "user.update", "user.delete"),
	"order.cancel": set("order.cancel"),
	"order.refund": set("order.refund"),
	"report.view": set("report.view"),
	"role.manage": set("role.manage"),
	"settings.manage": set("settings.manage"),
	"activity_log.view": set("activity_log.view"),
};
const OLD_BUILTIN: Record<string, string[]> = {
	admin: [
		"product.write",
		"product.delete",
		"category.write",
		"customer.write",
		"promotion.write",
		"order.cancel",
		"order.refund",
		"report.view",
		"user.view",
		"user.manage",
		"settings.manage",
		"activity_log.view",
	],
	manager: [
		"product.write",
		"category.write",
		"customer.write",
		"promotion.write",
		"order.cancel",
		"order.refund",
		"report.view",
		"user.view",
	],
	cashier: [],
};
const CUSTOM = ["product.write", "report.view", "user.view", "role.manage"];

const insertRole = (id: string, ws: string, name: string, perms: string[]) =>
	db()
		.prepare(
			"INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES (?, ?, ?, ?, 0)",
		)
		.bind(id, ws, name, JSON.stringify(perms));
const read = async () =>
	new Map(
		(
			await db()
				.prepare("SELECT id, name, permissions FROM roles")
				.all<{ id: string; name: string; permissions: string }>()
		).results.map((r) => [r.id, JSON.parse(r.permissions) as string[]]),
	);

describe("AUTH-P52 migration 0015 granular permissions (#639)", () => {
	let all: TestEnv["TEST_MIGRATIONS"] = [];
	let idx = 0;
	let before = new Map<string, string[]>();
	let after = new Map<string, string[]>();
	const fixtures: [string, string[]][] = [
		["role-b-custom", CUSTOM],
		["role-b-empty", []],
		["role-b-junk", ["product.write", "no.such.key", "product.write"]],
		["role-b-new", ["product.delete", "user.read"]],
		...Object.entries(SINGLE).map(
			([k], i) => [`role-single-${i}`, [k]] as [string, string[]],
		),
	];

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
		await db().batch([
			insertRole("role-custom", "default", "custom", CUSTOM),
			...fixtures.map(([id, p]) =>
				insertRole(id, id.startsWith("role-b-") ? "ws-b" : "default", id, p),
			),
		]);
		before = await read();
		await applyD1Migrations(db(), all.slice(idx, idx + 1));
		after = await read();
	});

	it("keeps every role row; super_admin holds the full list; built-ins keep their names", async () => {
		expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
		expect(after.get("role-super-admin")).toEqual([...permissions]);
		const names = await db()
			.prepare(
				"SELECT name FROM roles WHERE id LIKE 'role-%' AND is_system = 1",
			)
			.all<{ name: string }>();
		expect(names.results.map((r) => r.name).sort()).toEqual([
			"admin",
			"cashier",
			"manager",
			"super_admin",
		]);
	});

	it("built-in roles end up equal to the new presets", () => {
		for (const n of ["admin", "manager", "cashier"])
			expect(after.get(`role-${n}`), n).toEqual([
				...(builtinRolePermissions[n] as Permission[]),
			]);
	});

	it("each old key maps to exactly its new set", () => {
		fixtures.slice(4).forEach(([id], i) => {
			const old = Object.keys(SINGLE)[i] as string;
			expect(after.get(id), old).toEqual(
				normalizePermissions(SINGLE[old] as Permission[]),
			);
		});
	});

	it("every role outside super_admin gets pos.use and data.read; unknown keys are dropped; new keys survive", () => {
		for (const [id, p] of after) {
			expect(p, id).toContain("pos.use");
			expect(p, id).toContain("data.read");
			for (const k of p) expect(permissions, `${id} ${k}`).toContain(k);
		}
		expect(after.get("role-b-junk")).toEqual(
			normalizePermissions(["product.create", "product.update"])
				.concat(["pos.use", "data.read"])
				.sort((a, b) => permissions.indexOf(a) - permissions.indexOf(b)),
		);
		expect(after.get("role-b-new")).toEqual(
			set("product.read", "product.delete", "user.read").sort(
				(a, b) =>
					permissions.indexOf(a as Permission) -
					permissions.indexOf(b as Permission),
			),
		);
	});

	it("access is identical before and after for every gated route (built-ins, custom, per-key roles, other workspace)", () => {
		const oldNames: Record<string, string[]> = {
			"role-admin": OLD_BUILTIN.admin as string[],
			"role-manager": OLD_BUILTIN.manager as string[],
			"role-cashier": [],
		};
		const subjects = [...before].filter(
			([id]) =>
				id !== "role-super-admin" &&
				id !== "role-b-new" &&
				id !== "role-b-junk",
		);
		expect(subjects.length).toBeGreaterThan(10);
		for (const [id, now] of subjects) {
			const oldPerms = oldNames[id] ?? now;
			const newPerms = after.get(id) as string[];
			for (const [route, oldNeed, newNeed] of ROUTES) {
				// The one deliberate widening: user.create/update/delete imply user.read (#639), so a legacy
				// user.manage role without user.view can now list users. No built-in role is affected.
				const widened =
					oldPerms.includes("user.manage") &&
					!oldPerms.includes("user.view") &&
					/^GET \/users/.test(route);
				expect(can(newPerms, newNeed), `${id} ${route}`).toBe(
					widened || can(oldPerms, oldNeed),
				);
			}
		}
	});

	it("re-running the rewrite changes nothing", async () => {
		const sql = (all[idx] as { queries: string[] }).queries;
		for (const q of sql) await db().prepare(q).run();
		expect(await read()).toEqual(after);
	});
});
