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

type Cat = { id: number; name: string; description: string | null };

describe("category description", () => {
	let mgr = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/categories${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const data = async (res: Response) =>
		((await res.json()) as { data: Cat }).data;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedManager("mgr-cat");
	});

	it("creates with description (trimmed) and returns it on GET", async () => {
		const res = await call("POST", "", {
			name: "Roti",
			description: "  Roti segar  ",
		});
		expect(res.status).toBe(201);
		const cat = await data(res);
		expect(cat.description).toBe("Roti segar");
		expect((await data(await call("GET", `/${cat.id}`))).description).toBe(
			"Roti segar",
		);
		const list = (await (await call("GET", "")).json()) as { data: Cat[] };
		expect(list.data.find((c) => c.id === cat.id)?.description).toBe(
			"Roti segar",
		);
	});

	it("create without or with empty description stores null", async () => {
		expect((await data(await call("POST", "", { name: "A" }))).description)
			.toBeNull;
		const a = await data(await call("POST", "", { name: "B" }));
		expect(a.description).toBeNull();
		const b = await data(
			await call("POST", "", { name: "C", description: "   " }),
		);
		expect(b.description).toBeNull();
	});

	it("update sets, keeps when omitted, clears with empty string", async () => {
		const { id } = await data(await call("POST", "", { name: "Upd" }));
		const set = await data(
			await call("PUT", `/${id}`, { name: "Upd", description: "baru" }),
		);
		expect(set.description).toBe("baru");
		const kept = await data(await call("PUT", `/${id}`, { name: "Upd2" }));
		expect(kept).toMatchObject({ name: "Upd2", description: "baru" });
		const cleared = await data(
			await call("PUT", `/${id}`, { name: "Upd2", description: "" }),
		);
		expect(cleared.description).toBeNull();
	});

	it("accepts exactly 200 chars, rejects 201 with 400 on POST and PUT", async () => {
		expect(
			(await call("POST", "", { name: "Max", description: "x".repeat(200) }))
				.status,
		).toBe(201);
		const bad = await call("POST", "", {
			name: "Long",
			description: "x".repeat(201),
		});
		expect(bad.status).toBe(400);
		const { id } = await data(await call("POST", "", { name: "Put" }));
		const put = await call("PUT", `/${id}`, {
			name: "Put",
			description: "x".repeat(201),
		});
		expect(put.status).toBe(400);
		expect((await data(await call("GET", `/${id}`))).description).toBeNull();
		expect(
			(await call("POST", "", { name: "Num", description: 5 })).status,
		).toBe(400);
	});

	it("category inserted without description (old row) reads as null", async () => {
		await db()
			.prepare("INSERT INTO categories (id, name) VALUES (9101, 'Lama')")
			.run();
		expect((await data(await call("GET", "/9101"))).description).toBeNull();
	});
});
