/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedManager(id: string) {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, 'm', ?, 1, 'manager', 'role-manager', 1, ?, ?)",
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

describe("product validation", () => {
	let mgr = "";
	let productId = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/products${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const expect400 = async (res: Response, message: string) => {
		expect(res.status).toBe(400);
		const body = (await res.json()) as Fail;
		expect(body).toMatchObject({ success: false, message });
		expect(body.details).toBeDefined();
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedManager("mgr-prod");
		const res = await call("POST", "", { name: "Kopi", price: 1000 });
		expect(res.status).toBe(201);
		productId = ((await res.json()) as { data: { id: string } }).data.id;
	});

	it("POST /products without name: 400", async () => {
		await expect400(
			await call("POST", "", { price: 1000 }),
			"Validation error",
		);
	});

	it("POST /products with negative price: 400", async () => {
		await expect400(
			await call("POST", "", { name: "X", price: -1 }),
			"Validation error",
		);
	});

	it("PATCH /products/:id with wrong type: 400", async () => {
		await expect400(
			await call("PATCH", `/${productId}`, { price: "abc" }),
			"Validation error",
		);
	});

	it("POST /products/:id/options without name: 400", async () => {
		await expect400(
			await call("POST", `/${productId}/options`, { additionalPrice: 1 }),
			"Validation error",
		);
	});

	it("POST /products/:id/options with additionalPrice 'abc': 400", async () => {
		await expect400(
			await call("POST", `/${productId}/options`, {
				name: "Large",
				additionalPrice: "abc",
			}),
			"Validation error",
		);
	});

	it("POST /products/:id/options valid: 201", async () => {
		const res = await call("POST", `/${productId}/options`, {
			name: "Large",
			additionalPrice: 500,
		});
		expect(res.status).toBe(201);
	});
});
