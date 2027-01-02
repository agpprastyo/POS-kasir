/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("users extra routes and RBAC edge cases", () => {
	let superAdmin = "";
	let admin = "";
	let manager = "";
	let cashier = "";

	const call = (method: string, path: string, cookie = admin) =>
		SELF.fetch(`${API}/users${path}`, {
			method,
			headers: { Cookie: cookie, Origin: "http://localhost:5173" },
		});
	const send = (method: string, path: string, body: unknown, cookie = admin) =>
		SELF.fetch(`${API}/users${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-super-admin', 'super_admin', '[]', 1)",
			)
			.run();
		await db()
			.prepare(
				'INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES (\'role-user-mgr\', \'user_mgr\', \'["user.read","user.create","user.update","user.delete"]\', 0)',
			)
			.run();
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-cashier', 'cashier', '[\"pos.use\",\"data.read\"]', 0)",
			)
			.run();
		superAdmin = await seedAndSignIn("sa-extra-1", "super_admin", {
			roleId: "role-super-admin",
		});
		admin = await seedAndSignIn("adm-extra", "admin");
		manager = await seedAndSignIn("mgr-extra", "manager");
		cashier = await seedAndSignIn("csh-extra", "cashier");
		await seedUser("sa-extra-2", "super_admin", {
			roleId: "role-super-admin",
			email: "sa-extra-2@example.com",
		});
	});

	it("GET /users/:id returns 404 for unknown user and 403 without user.read", async () => {
		expect((await call("GET", "/no-such-user")).status).toBe(404);
		expect((await call("GET", "/adm-extra", cashier)).status).toBe(403);
	});

	it("POST /users supports roleId, rejects invalid roleId, and blocks super_admin creation by non-super-admin", async () => {
		const badRoleId = await send("POST", "", {
			name: "Bad",
			email: "bad-roleid@example.com",
			password: "password123",
			roleId: "no-such-role",
		});
		expect(badRoleId.status).toBe(400);

		const escalateSa = await send(
			"POST",
			"",
			{
				name: "Fake SA",
				email: "fake-sa@example.com",
				password: "password123",
				roleId: "role-super-admin",
			},
			admin,
		);
		expect(escalateSa.status).toBe(403);

		const byRoleId = await send("POST", "", {
			name: "By RoleId",
			email: "by-roleid@example.com",
			password: "password123",
			roleId: "role-cashier",
		});
		expect(byRoleId.status).toBe(201);
		expect(
			((await byRoleId.json()) as { data: { roleId: string } }).data,
		).toMatchObject({
			roleId: "role-cashier",
		});
	});

	it("POST /users blocks assigning a role with permissions the actor lacks", async () => {
		const userMgrCookie = await seedAndSignIn("um-extra-1", "user_mgr", {
			roleId: "role-user-mgr",
		});
		const res = await send(
			"POST",
			"",
			{
				name: "Too High",
				email: "too-high@example.com",
				password: "password123",
				role: "admin",
			},
			userMgrCookie,
		);
		expect(res.status).toBe(403);
	});

	it("PUT /users/:id enforces super_admin and permission escalation guards", async () => {
		const editSaAsAdmin = await send(
			"PUT",
			"/sa-extra-2",
			{ name: "Nope" },
			admin,
		);
		expect(editSaAsAdmin.status).toBe(403);

		const demoteSaAsSa = await send(
			"PUT",
			"/sa-extra-2",
			{ roleId: "role-cashier" },
			superAdmin,
		);
		expect(demoteSaAsSa.status).toBe(403);

		await seedUser("target-for-sa", "cashier", {
			email: "target-for-sa@example.com",
		});
		const grantSaAsAdmin = await send(
			"PUT",
			"/target-for-sa",
			{ roleId: "role-super-admin" },
			admin,
		);
		expect(grantSaAsAdmin.status).toBe(403);

		const userMgrCookie = await seedAndSignIn("um-extra-2", "user_mgr", {
			roleId: "role-user-mgr",
		});
		expect(
			(await send("PUT", "/adm-extra", { name: "Nope" }, userMgrCookie)).status,
		).toBe(403);

		expect(
			(
				await send(
					"PUT",
					"/target-for-sa",
					{ roleId: "role-admin" },
					userMgrCookie,
				)
			).status,
		).toBe(403);

		const badRoleId = await send("PUT", "/target-for-sa", {
			roleId: "missing-role",
		});
		expect(badRoleId.status).toBe(400);

		const okRoleId = await send("PUT", "/target-for-sa", {
			roleId: "role-manager",
		});
		expect(okRoleId.status).toBe(200);
	});

	it("POST /users/:id/toggle-status enforces 403, 404, super_admin guard, and reactivates inactive user", async () => {
		expect(
			(await call("POST", "/target-for-sa/toggle-status", manager)).status,
		).toBe(403);
		expect((await call("POST", "/no-such-user/toggle-status")).status).toBe(
			404,
		);
		expect((await call("POST", "/sa-extra-2/toggle-status")).status).toBe(403);

		await seedUser("toggle-u", "cashier", { email: "toggle-u@example.com" });
		const off = await call("POST", "/toggle-u/toggle-status");
		expect(off.status).toBe(200);
		expect(
			((await off.json()) as { data: { isActive: boolean } }).data.isActive,
		).toBe(false);

		const on = await call("POST", "/toggle-u/toggle-status");
		expect(on.status).toBe(200);
		expect(
			((await on.json()) as { data: { isActive: boolean } }).data.isActive,
		).toBe(true);
	});

	it("DELETE /users/:id enforces 403, 404, super_admin rules, and deactivates regular user", async () => {
		expect((await call("DELETE", "/toggle-u", manager)).status).toBe(403);
		expect((await call("DELETE", "/no-such-user")).status).toBe(404);
		expect((await call("DELETE", "/sa-extra-2", admin)).status).toBe(403);
		expect((await call("DELETE", "/sa-extra-1", superAdmin)).status).toBe(200);

		// sa-extra-2 is now the last active super_admin
		const sa2Cookie = await seedAndSignIn("sa-extra-3", "super_admin", {
			roleId: "role-super-admin",
			email: "sa-extra-3@example.com",
		});
		expect((await call("DELETE", "/sa-extra-2", sa2Cookie)).status).toBe(403);

		await seedUser("del-u", "cashier", { email: "del-u@example.com" });
		const del = await call("DELETE", "/del-u", admin);
		expect(del.status).toBe(200);
	});

	it("DELETE /users/:id/mfa enforces super_admin only, 404, and resets MFA + sessions", async () => {
		const saCookie = await seedAndSignIn("sa-mfa-actor", "super_admin", {
			roleId: "role-super-admin",
			email: "sa-mfa-actor@example.com",
		});
		expect((await call("DELETE", "/toggle-u/mfa", admin)).status).toBe(403);
		expect((await call("DELETE", "/no-such-user/mfa", saCookie)).status).toBe(
			404,
		);

		await seedUser("mfa-target", "cashier", {
			email: "mfa-target@example.com",
		});
		const reset = await call("DELETE", "/mfa-target/mfa", saCookie);
		expect(reset.status).toBe(200);
	});

	it("GET /users/:id/sessions enforces 401, 403, 404, and returns active sessions with isCurrent", async () => {
		const unauth = await SELF.fetch(`${API}/users/adm-extra/sessions`, {
			method: "GET",
			headers: { Origin: "http://localhost:5173" },
		});
		expect(unauth.status).toBe(401);
		expect((await call("GET", "/adm-extra/sessions", cashier)).status).toBe(
			403,
		);
		expect((await call("GET", "/no-such-user/sessions")).status).toBe(404);

		const selfRes = await call("GET", "/adm-extra/sessions", admin);
		expect(selfRes.status).toBe(200);
		const selfJson = (await selfRes.json()) as {
			data: Array<{ id: string; isCurrent: boolean }>;
		};
		expect(selfJson.data.length).toBeGreaterThanOrEqual(1);
		expect(selfJson.data.some((s) => s.isCurrent)).toBe(true);

		const otherRes = await call("GET", "/csh-extra/sessions", admin);
		expect(otherRes.status).toBe(200);
		const otherJson = (await otherRes.json()) as {
			data: Array<{ id: string; isCurrent: boolean }>;
		};
		expect(otherJson.data.length).toBeGreaterThanOrEqual(1);
		expect(otherJson.data.every((s) => !s.isCurrent)).toBe(true);
	});

	it("DELETE /users/:id/sessions/:sessionId enforces 403, 404, and revokes existing session", async () => {
		expect(
			(await call("DELETE", "/adm-extra/sessions/s1", manager)).status,
		).toBe(403);
		expect((await call("DELETE", "/no-such-user/sessions/s1")).status).toBe(
			404,
		);
		expect(
			(await call("DELETE", "/adm-extra/sessions/no-such-session")).status,
		).toBe(404);

		await seedUser("sess-owner", "cashier", {
			email: "sess-owner@example.com",
		});
		const now = Date.now();
		await db()
			.prepare(
				"INSERT INTO session (id, token, user_id, expires_at, created_at, updated_at) VALUES ('sess-to-revoke', 'tok-revoke', 'sess-owner', ?, ?, ?)",
			)
			.bind(now + 60_000, now, now)
			.run();
		const res = await call("DELETE", "/sess-owner/sessions/sess-to-revoke");
		expect(res.status).toBe(200);
	});
});
