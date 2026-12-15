/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { user, userToggle } from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "manager" | "admin" | "cashier") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			`INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, 'm', ?, 1, '${role}', 'role-${role}', 1, ?, ?)`,
		)
		.bind(id, `${id}@example.com`, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({
			email: `${id}@example.com`,
			password: "password123",
		}),
	});
	expect(res.status).toBe(200);
	return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

describe("user responses and guards", () => {
	let adm = "";
	let mgr = "";
	const call = (method: string, path: string) =>
		SELF.fetch(`${API}/users${path}`, { method, headers: { Cookie: adm } });
	const send = (method: string, path: string, body: unknown, cookie = adm) =>
		SELF.fetch(`${API}/users${path}`, {
			method,
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	const newUser = {
		name: "Ana",
		email: "ana@example.com",
		password: "secret123",
		role: "cashier",
	};
	const seedTarget = async (user = newUser) =>
		((await (await send("POST", "", user)).json()) as { data: { id: string } })
			.data.id;
	const loginStatus = async (email: string, password: string) =>
		(
			await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ email, password }),
			})
		).status;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		adm = await seedUser("adm-usr", "admin");
		mgr = await seedUser("mgr-usr", "manager");
	});

	it("GET /users and /users/:id match the shared schema, no secrets", async () => {
		const list = ((await (await call("GET", "")).json()) as { data: unknown[] })
			.data;
		expect(list.length).toBeGreaterThan(0);
		for (const r of list) user.parse(r);
		const one = (
			(await (await call("GET", "/adm-usr")).json()) as {
				data: unknown;
			}
		).data;
		expect(Object.keys(user.parse(one)).sort()).toEqual(
			[
				"createdAt",
				"email",
				"id",
				"image",
				"isActive",
				"name",
				"role",
				"roleId",
			].sort(),
		);
	});

	it("POST /users/:id/toggle-status on self: 400", async () => {
		const res = await call("POST", "/adm-usr/toggle-status");
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Cannot toggle your own status",
		});
	});

	it("DELETE /users/:id on self: 400", async () => {
		const res = await call("DELETE", "/adm-usr");
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Cannot delete your own account",
		});
	});

	it("POST /users/:id/toggle-status data matches the shared schema", async () => {
		const now = Date.now();
		await db()
			.prepare(
				"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES ('u-t', 't', 't@example.com', 1, 'cashier', 'role-cashier', 1, ?, ?)",
			)
			.bind(now, now)
			.run();
		const res = await call("POST", "/u-t/toggle-status");
		expect(res.status).toBe(200);
		expect(
			userToggle.parse(((await res.json()) as { data: unknown }).data),
		).toEqual({ id: "u-t", isActive: false });
	});

	// PNTC: AUTH-P12
	it("AUTH-P12 POST /users creates a user that can sign in; no hash in response", async () => {
		const res = await send("POST", "", newUser);
		expect(res.status).toBe(201);
		const text = await res.text();
		expect(text).not.toMatch(/password|hash/i);
		const data = (JSON.parse(text) as { data: unknown }).data;
		expect(user.parse(data)).toMatchObject({
			name: "Ana",
			email: "ana@example.com",
			role: "cashier",
			isActive: true,
		});
		expect(await loginStatus("ana@example.com", "secret123")).toBe(200);
		expect(await loginStatus("ana@example.com", "wrong-pass")).toBe(401);
	});

	// PNTC: AUTH-P13
	it("AUTH-P13 PUT /users/:id updates name, email and role", async () => {
		const id = await seedTarget();
		const res = await send("PUT", `/${id}`, {
			name: "Tia",
			email: "tia@example.com",
			role: "manager",
		});
		expect(res.status).toBe(200);
		const text = await res.text();
		expect(text).not.toMatch(/password|hash/i);
		expect(
			user.parse((JSON.parse(text) as { data: unknown }).data),
		).toMatchObject({
			id,
			name: "Tia",
			email: "tia@example.com",
			role: "manager",
		});
	});

	// PNTC: AUTH-N21
	it("AUTH-N21 POST /users with invalid body: 400", async () => {
		const id = await seedTarget();
		for (const bad of [
			{ ...newUser, password: "1234567" },
			{ ...newUser, email: "not-an-email" },
			{ ...newUser, role: "owner" },
			{ ...newUser, name: " " },
		]) {
			const res = await send("POST", "", bad);
			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({ success: false });
		}
		expect((await send("PUT", `/${id}`, { role: "owner" })).status).toBe(400);
		const list = (
			(await (await call("GET", "")).json()) as {
				data: { email: string; role: string }[];
			}
		).data;
		expect(list.filter((u) => u.email === "ana@example.com")).toHaveLength(1);
		expect(list.find((u) => u.email === "ana@example.com")?.role).toBe(
			"cashier",
		);
	});

	// PNTC: AUTH-N22
	it("AUTH-N22 POST and PUT /users as manager: 403", async () => {
		expect((await send("POST", "", newUser, mgr)).status).toBe(403);
		expect((await send("PUT", "/adm-usr", { name: "x" }, mgr)).status).toBe(
			403,
		);
	});

	// PNTC: AUTH-N23
	it("AUTH-N23 POST and PUT /users without session: 401", async () => {
		expect((await send("POST", "", newUser, "")).status).toBe(401);
		expect((await send("PUT", "/adm-usr", { name: "x" }, "")).status).toBe(401);
	});

	// PNTC: AUTH-N24
	it("AUTH-N24 duplicate email on POST and PUT /users: 409", async () => {
		const id = await seedTarget({ ...newUser, email: "bob@example.com" });
		await seedTarget();
		const dupCreate = await send("POST", "", {
			...newUser,
			email: "ANA@example.com",
		});
		expect(dupCreate.status).toBe(409);
		expect(await dupCreate.json()).toMatchObject({
			message: "Email already registered",
		});
		expect(
			(await send("PUT", `/${id}`, { email: "ana@example.com" })).status,
		).toBe(409);
	});

	// PNTC: AUTH-N25
	it("AUTH-N25 PUT /users/:id on self cannot change own role: 400", async () => {
		const res = await send("PUT", "/adm-usr", { role: "cashier" });
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			message: "Cannot change your own role",
		});
		expect((await send("PUT", "/adm-usr", { name: "Boss" })).status).toBe(200);
	});

	// PNTC: AUTH-P14
	it("AUTH-P14 PUT /users/:id on self with unchanged role and own email: 200", async () => {
		const res = await send("PUT", "/adm-usr", {
			name: "Boss",
			email: "adm-usr@example.com",
			role: "admin",
		});
		expect(res.status).toBe(200);
		expect(
			user.parse(((await res.json()) as { data: unknown }).data),
		).toMatchObject({ id: "adm-usr", name: "Boss", role: "admin" });
	});

	// PNTC: AUTH-P15
	it("AUTH-P15 user with a changed email signs in with the new one", async () => {
		const id = await seedTarget();
		expect(
			(await send("PUT", `/${id}`, { email: "New@Example.com" })).status,
		).toBe(200);
		expect(await loginStatus("new@example.com", "secret123")).toBe(200);
		expect(await loginStatus("ana@example.com", "secret123")).toBe(401);
	});

	// PNTC: AUTH-N26
	it("AUTH-N26 PUT /users/:id unknown id: 404", async () => {
		const res = await send("PUT", "/nope", { name: "x" });
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ message: "User not found" });
	});
});
