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

type Fail = { success: boolean; message: string; details?: unknown };

describe("customer validation", () => {
	let mgr = "";
	let cashier = "";
	let customerId = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/customers${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const expect400 = async (res: Response, field: string) => {
		expect(res.status).toBe(400);
		const body = (await res.json()) as Fail;
		expect(body).toMatchObject({ success: false, message: "Validation error" });
		expect(body.details).toMatchObject({
			fieldErrors: { [field]: expect.any(Array) },
		});
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr-cust", "manager");
		cashier = await seedUser("cash-cust", "cashier");
		const res = await call("POST", "", { name: "Ani" });
		expect(res.status).toBe(201);
		customerId = customer.parse(
			((await res.json()) as { data: unknown }).data,
		).id;
	});

	it("POST /customers without name: 400", async () => {
		await expect400(await call("POST", "", { phone: "0812" }), "name");
	});

	it("POST /customers with bad email: 400", async () => {
		await expect400(
			await call("POST", "", { name: "X", email: "nope" }),
			"email",
		);
	});

	it("PUT /customers/:id with wrong type: 400", async () => {
		await expect400(await call("PUT", `/${customerId}`, { name: 1 }), "name");
	});

	it("GET /customers rows match the shared schema", async () => {
		const res = await call("GET", "");
		const rows = ((await res.json()) as { data: unknown[] }).data;
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) customer.parse(r);
	});

	it("CUST-P01 distinct phones create; PUT keeping own phone: 200", async () => {
		for (const phone of ["0811", "0822"]) {
			const res = await call("POST", "", { name: "P", phone });
			expect(res.status).toBe(201);
		}
		const res = await call("POST", "", { name: "Own", phone: "0833" });
		const own = customer.parse(((await res.json()) as { data: unknown }).data);
		const put = await call("PUT", `/${own.id}`, {
			name: "Own2",
			phone: "0833",
		});
		expect(put.status).toBe(200);
	});

	it("CUST-N01 duplicate phone on POST: 409, no row or activity added", async () => {
		await call("POST", "", { name: "Dup", phone: "0899" });
		const count = async (sql: string) =>
			(await db().prepare(sql).first<{ n: number }>())?.n;
		const rows = "SELECT count(*) n FROM customers";
		const logs =
			"SELECT count(*) n FROM activity_logs WHERE entity_type = 'CUSTOMER'";
		const [r0, l0] = [await count(rows), await count(logs)];
		const res = await call("POST", "", { name: "Dup2", phone: "0899" });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Phone already registered",
		});
		expect(await count(rows)).toBe(r0);
		expect(await count(logs)).toBe(l0);
	});

	it("CUST-N02 PUT to another customer's phone: 409, row unchanged", async () => {
		await call("POST", "", { name: "Taken", phone: "0877" });
		const res = await call("POST", "", { name: "Mover", phone: "0866" });
		const mover = customer.parse(
			((await res.json()) as { data: unknown }).data,
		);
		const put = await call("PUT", `/${mover.id}`, { phone: "0877" });
		expect(put.status).toBe(409);
		expect(await put.json()).toMatchObject({
			message: "Phone already registered",
		});
		const after = await call("GET", `/${mover.id}`);
		expect(
			((await after.json()) as { data: { phone: string } }).data.phone,
		).toBe("0866");
	});

	it("CUST-N03 PUT unknown id: 404", async () => {
		const res = await call("PUT", "/nope", { name: "X" });
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ message: "Customer not found" });
	});

	// PNTC: CUST-N04
	it("CUST-N04 GET unknown id: 404", async () => {
		const res = await call("GET", "/nope");
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ message: "Customer not found" });
	});

	// PNTC: CUST-N05
	it("CUST-N05 cashier 403 and anonymous 401 on POST/PUT; nothing written", async () => {
		const count = async () =>
			(
				await db()
					.prepare("SELECT count(*) n FROM customers WHERE name = 'Nope'")
					.first<{ n: number }>()
			)?.n;
		for (const [method, path] of [
			["POST", ""],
			["PUT", `/${customerId}`],
		] as const) {
			for (const [cookie, status] of [
				[cashier, 403],
				["", 401],
			] as const) {
				const res = await SELF.fetch(`${API}/customers${path}`, {
					method,
					headers: { Cookie: cookie, "Content-Type": "application/json" },
					body: JSON.stringify({ name: "Nope" }),
				});
				expect(res.status).toBe(status);
			}
		}
		expect(await count()).toBe(0);
		const after = await call("GET", `/${customerId}`);
		expect(((await after.json()) as { data: { name: string } }).data.name).toBe(
			"Ani",
		);
	});
});
