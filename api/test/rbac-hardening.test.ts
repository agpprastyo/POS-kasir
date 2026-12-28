/// <reference types="@cloudflare/vitest-pool-workers" />
import {
	applyD1Migrations,
	createExecutionContext,
	env,
	waitOnExecutionContext,
} from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seedAndSignIn, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const testEnv = env as TestEnv;
const db = () => testEnv.DB;
const BASE = "http://localhost:8787";
const ORIGIN = "http://localhost:5173";

// Requests go through worker.fetch with our own ExecutionContext so `settle()` awaits the
// audit inserts (ctx.waitUntil) without sleeping.
const pending: ExecutionContext[] = [];
const fetchApp = (url: string, init?: RequestInit, e: object = testEnv) => {
	const ctx = createExecutionContext();
	pending.push(ctx);
	return worker.fetch(new Request(url, init), e as TestEnv, ctx);
};
const settle = async () => {
	await Promise.all(pending.splice(0).map(waitOnExecutionContext));
};
const call = (method: string, path: string, cookie?: string, body?: unknown) =>
	fetchApp(`${BASE}/api/v1${path}`, {
		method,
		headers: {
			...(cookie ? { Cookie: cookie } : {}),
			Origin: ORIGIN,
			...(body !== undefined ? { "Content-Type": "application/json" } : {}),
		},
		...(body !== undefined ? { body: JSON.stringify(body) } : {}),
	});

const mkRole = (id: string, perms: string[]) =>
	db()
		.prepare(
			"INSERT INTO roles (id, name, permissions, is_system) VALUES (?, ?, ?, 0)",
		)
		.bind(id, id, JSON.stringify(perms))
		.run();

/** Actor holds only user create/update/delete + user.read; `bigger` adds report.view on top. */
async function setup() {
	// pos.use + data.read: the built-in cashier holds them since #639, so the actor must too to outrank it.
	await mkRole("role-lowmgr", [
		"user.create",
		"user.update",
		"user.delete",
		"user.read",
		"pos.use",
		"data.read",
	]);
	await mkRole("role-bigger", [
		"user.create",
		"user.update",
		"user.delete",
		"user.read",
		"report.view",
	]);
	const actor = await seedAndSignIn("actor", "lowmgr", {
		roleId: "role-lowmgr",
	});
	await seedUser("big", "bigger", { roleId: "role-bigger" });
	await seedUser("small", "cashier", { roleId: "role-cashier" });
	return actor;
}

const userRow = (id: string) =>
	db()
		.prepare("SELECT role_id, is_active FROM user WHERE id = ?")
		.bind(id)
		.first<{ role_id: string; is_active: number }>();

const activityDetails = async (entityId: string) => {
	await settle();
	const row = await db()
		.prepare(
			"SELECT details FROM activity_logs WHERE entity_id = ? AND action_type = 'UPDATE'",
		)
		.bind(entityId)
		.first<{ details: string }>();
	return JSON.parse(row?.details ?? "null");
};

const signUpOwner = (e: object) =>
	fetchApp(
		`${BASE}/api/auth/sign-up/email`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: ORIGIN },
			body: JSON.stringify({
				name: "Owner",
				email: "owner@example.com",
				password: "password123",
			}),
		},
		e,
	);

/** DB whose matching statements first run `hook` on execution (simulates a concurrent write). */
function hookedDb(match: RegExp, hook: () => Promise<unknown>) {
	const wrap = (stmt: D1PreparedStatement): D1PreparedStatement =>
		new Proxy(stmt, {
			get(t, prop) {
				if (prop === "bind") return (...a: unknown[]) => wrap(t.bind(...a));
				const v = Reflect.get(t, prop, t);
				if (typeof v !== "function") return v;
				const fn = v as (...x: unknown[]) => unknown;
				return ["run", "all", "raw", "first"].includes(String(prop))
					? async (...a: unknown[]) => {
							await hook();
							return fn.apply(t, a);
						}
					: fn.bind(t);
			},
		});
	return new Proxy(db(), {
		get(t, prop) {
			if (prop === "prepare")
				return (sql: string) =>
					match.test(sql) ? wrap(t.prepare(sql)) : t.prepare(sql);
			const v = Reflect.get(t, prop, t);
			return typeof v === "function" ? v.bind(t) : v;
		},
	});
}

beforeAll(async () => {
	await applyD1Migrations(db(), testEnv.TEST_MIGRATIONS);
});

describe("RBAC hardening (#398)", () => {
	// PNTC: AUTH-N37
	it("AUTH-N37 user create/update/delete holder cannot edit, demote, deactivate or delete a user whose role outranks them", async () => {
		const actor = await setup();

		const edits = [
			["PUT", "/users/big", { name: "Pwned" }],
			["PUT", "/users/big", { roleId: "role-cashier" }],
			["POST", "/users/big/toggle-status", undefined],
			["DELETE", "/users/big", undefined],
		] as const;
		for (const [method, path, body] of edits) {
			const res = await call(method, path, actor, body);
			expect(res.status, `${method} ${path}`).toBe(403);
			expect(await res.json()).toMatchObject({
				message: expect.stringContaining("permissions you do not hold"),
			});
		}
		expect(await userRow("big")).toEqual({
			role_id: "role-bigger",
			is_active: 1,
		});
		expect(
			await db()
				.prepare("SELECT name FROM user WHERE id = 'big'")
				.first<{ name: string }>(),
		).toEqual({ name: "bigger" });

		// 401 without session, 404 for an unknown target
		for (const [method, path, body] of [
			["PUT", "/users/big", { name: "x" }],
			["POST", "/users/big/toggle-status", undefined],
			["DELETE", "/users/big", undefined],
		] as const)
			expect((await call(method, path, undefined, body)).status).toBe(401);
		for (const [method, path, body] of [
			["PUT", "/users/nope", { name: "x" }],
			["POST", "/users/nope/toggle-status", undefined],
			["DELETE", "/users/nope", undefined],
		] as const)
			expect((await call(method, path, actor, body)).status).toBe(404);
	});

	// PNTC: AUTH-P20
	it("AUTH-P20 user create/update/delete holder can still manage a user whose role is a subset of their own", async () => {
		const actor = await setup();
		expect(
			(await call("PUT", "/users/small", actor, { name: "Renamed" })).status,
		).toBe(200);
		expect(
			(await call("POST", "/users/small/toggle-status", actor)).status,
		).toBe(200);
		expect((await userRow("small"))?.is_active).toBe(0);
		expect((await call("DELETE", "/users/small", actor)).status).toBe(200);

		// a super admin may manage anyone below super admin
		const sup = await seedAndSignIn("sup", "super_admin", {
			roleId: "role-super-admin",
		});
		expect((await call("PUT", "/users/big", sup, { name: "Ok" })).status).toBe(
			200,
		);
	});

	// PNTC: AUTH-P21
	it("AUTH-P21 audit log keeps old/new roleId and permission diff for user and role updates", async () => {
		const sup = await seedAndSignIn("sup", "super_admin", {
			roleId: "role-super-admin",
		});
		await mkRole("role-aud", ["report.view", "user.read"]);
		await seedUser("tgt", "cashier", { roleId: "role-cashier" });

		const res = await call("PUT", "/users/tgt", sup, { roleId: "role-aud" });
		expect(res.status).toBe(200);
		expect(await activityDetails("tgt")).toEqual({
			fields: ["roleId"],
			roleId: { old: "role-cashier", new: "role-aud" },
			permissions: {
				added: ["report.view", "user.read"],
				removed: ["pos.use", "data.read"],
			},
		});

		// no role change: no role diff
		await call("PUT", "/users/tgt", sup, { name: "Same role" });
		await settle();
		const logs = await db()
			.prepare(
				"SELECT details FROM activity_logs WHERE entity_id = 'tgt' AND action_type = 'UPDATE' ORDER BY created_at, rowid",
			)
			.all<{ details: string }>();
		expect(JSON.parse(logs.results[1]?.details ?? "null")).toEqual({
			fields: ["name"],
		});

		const roleRes = await call("PUT", "/roles/role-aud", sup, {
			permissions: ["report.view", "product.create", "product.update"],
		});
		expect(roleRes.status).toBe(200);
		expect(await activityDetails("role-aud")).toEqual({
			fields: ["permissions"],
			permissions: {
				added: ["product.read", "product.create", "product.update"],
				removed: ["user.read"],
			},
		});
	});

	// PNTC: AUTH-N38
	it("AUTH-N38 DELETE /roles/:id is one conditional statement: a user assigned mid-delete keeps the role", async () => {
		const sup = await seedAndSignIn("sup", "super_admin", {
			roleId: "role-super-admin",
		});
		await mkRole("role-race", []);
		await seedUser("racer", "cashier", { roleId: "role-cashier" });

		// A concurrent assignment lands right before the DELETE statement runs. With the old
		// check-then-delete the in-use check had already passed, orphaning user.role_id.
		let injected = false;
		const racing = hookedDb(/^delete from "roles"/i, async () => {
			if (injected) return;
			injected = true;
			await db()
				.prepare("UPDATE user SET role_id = 'role-race' WHERE id = 'racer'")
				.run();
		});
		const res = await fetchApp(
			`${BASE}/api/v1/roles/role-race`,
			{ method: "DELETE", headers: { Cookie: sup, Origin: ORIGIN } },
			{ ...testEnv, DB: racing },
		);
		expect(injected).toBe(true);
		expect(res.status).toBe(409);
		expect(
			await db()
				.prepare(
					"SELECT count(*) AS n FROM user u LEFT JOIN roles r ON r.id = u.role_id WHERE r.id IS NULL",
				)
				.first<{ n: number }>(),
		).toEqual({ n: 0 });
		expect(
			await db().prepare("SELECT id FROM roles WHERE id = 'role-race'").first(),
		).not.toBeNull();

		// unassigned role still deletes; 404 / 403 / 401 unchanged
		await db()
			.prepare("UPDATE user SET role_id = 'role-cashier' WHERE id = 'racer'")
			.run();
		expect((await call("DELETE", "/roles/role-race", sup)).status).toBe(200);
		expect((await call("DELETE", "/roles/role-race", sup)).status).toBe(404);
		expect((await call("DELETE", "/roles/role-super-admin", sup)).status).toBe(
			403,
		);
		expect((await call("DELETE", "/roles/role-race")).status).toBe(401);
		const cashier = await seedAndSignIn("cash", "cashier");
		expect((await call("DELETE", "/roles/role-race", cashier)).status).toBe(
			403,
		);
	});

	// PNTC: AUTH-N71
	it("AUTH-N71 PUT/POST /users assign the role in one conditional statement: a role deleted mid-assign is rejected", async () => {
		const sup = await seedAndSignIn("sup", "super_admin", {
			roleId: "role-super-admin",
		});
		await seedUser("racer", "cashier", { roleId: "role-cashier" });
		const orphans = () =>
			db()
				.prepare(
					"SELECT count(*) AS n FROM user u LEFT JOIN roles r ON r.id = u.role_id WHERE r.id IS NULL",
				)
				.first<{ n: number }>();
		const dropRole = () =>
			db().prepare("DELETE FROM roles WHERE id = 'role-race'").run();

		// PUT: the role is deleted right before the UPDATE runs
		await mkRole("role-race", []);
		let injected = false;
		const racingPut = hookedDb(/^update "user"/i, async () => {
			if (injected) return;
			injected = true;
			await dropRole();
		});
		const put = await fetchApp(
			`${BASE}/api/v1/users/racer`,
			{
				method: "PUT",
				headers: {
					Cookie: sup,
					Origin: ORIGIN,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ roleId: "role-race" }),
			},
			{ ...testEnv, DB: racingPut },
		);
		expect(injected).toBe(true);
		expect(put.status).toBe(400);
		expect(await userRow("racer")).toMatchObject({ role_id: "role-cashier" });

		// POST: the role is deleted right before the INSERT batch runs
		await mkRole("role-race", []);
		let droppedOnPost = false;
		const racingPost = new Proxy(db(), {
			get(t, prop) {
				if (prop === "batch")
					return async (stmts: D1PreparedStatement[]) => {
						droppedOnPost = true;
						await dropRole();
						return t.batch(stmts);
					};
				const v = Reflect.get(t, prop, t);
				return typeof v === "function" ? v.bind(t) : v;
			},
		});
		const post = await fetchApp(
			`${BASE}/api/v1/users`,
			{
				method: "POST",
				headers: {
					Cookie: sup,
					Origin: ORIGIN,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					name: "New",
					email: "new@example.com",
					password: "password123",
					roleId: "role-race",
				}),
			},
			{ ...testEnv, DB: racingPost },
		);
		expect(droppedOnPost).toBe(true);
		expect(post.status).toBe(400);
		expect(
			await db()
				.prepare("SELECT id FROM user WHERE email = 'new@example.com'")
				.first(),
		).toBeNull();
		expect(
			await db()
				.prepare(
					"SELECT id FROM account WHERE password IS NOT NULL AND user_id NOT IN (SELECT id FROM user)",
				)
				.first(),
		).toBeNull();
		expect(await orphans()).toEqual({ n: 0 });

		// unraced assignment still works
		await mkRole("role-race", []);
		expect(
			(await call("PUT", "/users/racer", sup, { roleId: "role-race" })).status,
		).toBe(200);
		const ok = await call("POST", "/users", sup, {
			name: "New",
			email: "new@example.com",
			password: "password123",
			roleId: "role-race",
		});
		expect(ok.status).toBe(201);
		expect(await orphans()).toEqual({ n: 0 });
	});

	// PNTC: AUTH-N39
	it("AUTH-N39 failed first-user promotion releases the bootstrap claim", async () => {
		const failing = new Proxy(db(), {
			get(t, prop) {
				if (prop === "prepare")
					return (sql: string) => {
						if (/^update "user" set "role_id"/i.test(sql))
							throw new Error("D1 down");
						return t.prepare(sql);
					};
				const v = Reflect.get(t, prop, t);
				return typeof v === "function" ? v.bind(t) : v;
			},
		});
		const bad = await signUpOwner({ ...testEnv, DB: failing });
		expect(bad.status).toBe(500);
		expect(
			await db().prepare("SELECT count(*) AS n FROM user").first(),
		).toEqual({ n: 0 });
		expect(
			await db()
				.prepare("SELECT key FROM settings WHERE key = 'bootstrap_claimed'")
				.first(),
		).toBeNull();

		// bootstrap can be retried and promotes normally
		const retry = await signUpOwner(testEnv);
		expect(retry.status).toBe(200);
		expect(
			await db()
				.prepare("SELECT role_id FROM user WHERE email = 'owner@example.com'")
				.first(),
		).toEqual({ role_id: "role-super-admin" });
	});

	// PNTC: AUTH-N72
	it("AUTH-N72 failed bootstrap cleanup keeps the promotion error and logs both", async () => {
		const failing = new Proxy(db(), {
			get(t, prop) {
				if (prop === "batch")
					return async () => {
						throw new Error("batch down");
					};
				if (prop === "prepare")
					return (sql: string) => {
						if (/^update "user" set "role_id"/i.test(sql))
							throw new Error("promotion down");
						return t.prepare(sql);
					};
				const v = Reflect.get(t, prop, t);
				return typeof v === "function" ? v.bind(t) : v;
			},
		});
		const logged: string[] = [];
		const spy = vi.spyOn(console, "error").mockImplementation((...a) => {
			logged.push(a.map((x) => (x instanceof Error ? x.message : x)).join(" "));
		});
		try {
			const res = await signUpOwner({ ...testEnv, DB: failing });
			expect(res.status).toBe(500);
		} finally {
			spy.mockRestore();
		}
		expect(logged.join("\n")).toContain("promotion down");
		expect(logged.join("\n")).toContain("batch down");
	});

	// PNTC: AUTH-N73
	it("AUTH-N73 sign-up that succeeds without user.id releases the bootstrap claim", async () => {
		const spy = vi
			.spyOn(Response.prototype, "json")
			.mockResolvedValueOnce({} as never);
		try {
			expect((await signUpOwner(testEnv)).status).toBe(200);
		} finally {
			spy.mockRestore();
		}
		expect(
			await db()
				.prepare("SELECT key FROM settings WHERE key = 'bootstrap_claimed'")
				.first(),
		).toBeNull();
	});
});
