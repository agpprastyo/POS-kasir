/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { customer } from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "manager" | "admin") {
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

type Fail = { success: boolean; message: string; details?: unknown };

describe("customer validation", () => {
	let mgr = "";
	let customerId = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/customers${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const expect400 = async (res: Response) => {
		expect(res.status).toBe(400);
		const body = (await res.json()) as Fail;
		expect(body).toMatchObject({ success: false, message: "Validation error" });
		expect(body.details).toBeDefined();
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr-cust", "manager");
		const res = await call("POST", "", { name: "Ani" });
		expect(res.status).toBe(201);
		customerId = customer.parse(
			((await res.json()) as { data: unknown }).data,
		).id;
	});

	it("POST /customers without name: 400", async () => {
		await expect400(await call("POST", "", { phone: "0812" }));
	});

	it("POST /customers with bad email: 400", async () => {
		await expect400(await call("POST", "", { name: "X", email: "nope" }));
	});

	it("PUT /customers/:id with wrong type: 400", async () => {
		await expect400(await call("PUT", `/${customerId}`, { name: 1 }));
	});

	it("GET /customers rows match the shared schema", async () => {
		const res = await call("GET", "");
		const rows = ((await res.json()) as { data: unknown[] }).data;
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) customer.parse(r);
	});
});
