/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedManager(id: string, role = "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, 'm', ?, 1, ?, ?, 1, ?, ?)",
		)
		.bind(id, `${id}@example.com`, role, `role-${role}`, now, now)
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
	let cashier = "";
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
		cashier = await seedManager("cash-cat", "cashier");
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
		const first = await data(await call("POST", "", { name: "A" }));
		expect(first.description).toBeNull();
		expect(
			(await data(await call("GET", `/${first.id}`))).description,
		).toBeNull();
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

	const message = async (res: Response) =>
		((await res.json()) as { message: string }).message;
	const actions = async (id: number, action: string) =>
		(
			await db()
				.prepare(
					"SELECT COUNT(*) AS n FROM activity_logs WHERE entity_type = 'CATEGORY' AND entity_id = ? AND action_type = ?",
				)
				.bind(String(id), action)
				.first<{ n: number }>()
		)?.n;

	// PNTC: PROD-N17
	it("duplicate name on POST and PUT returns 409, rows and activity unchanged", async () => {
		await call("POST", "", { name: "Dup" });
		const other = await data(await call("POST", "", { name: "Dup2" }));
		const post = await call("POST", "", { name: "Dup" });
		expect(post.status).toBe(409);
		expect(await message(post)).toBe("Category already exists");
		const put = await call("PUT", `/${other.id}`, { name: "Dup" });
		expect(put.status).toBe(409);
		expect((await data(await call("GET", `/${other.id}`))).name).toBe("Dup2");
		const list = (await (await call("GET", "")).json()) as { data: Cat[] };
		expect(list.data.filter((x) => x.name === "Dup")).toHaveLength(1);
		expect(await actions(other.id, "UPDATE")).toBe(0);
	});

	// PNTC: PROD-N18
	it("delete with products using it returns 409; unused deletes", async () => {
		const used = await data(await call("POST", "", { name: "Used" }));
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, stock, category_id) VALUES ('p-cat-used', 'P', 1000, 1, ?)",
			)
			.bind(used.id)
			.run();
		const res = await call("DELETE", `/${used.id}`);
		expect(res.status).toBe(409);
		expect(await message(res)).toBe("Category is in use");
		expect((await call("GET", `/${used.id}`)).status).toBe(200);
		expect(await actions(used.id, "DELETE")).toBe(0);
		const free = await data(await call("POST", "", { name: "Free" }));
		expect((await call("DELETE", `/${free.id}`)).status).toBe(200);
	});

	// PNTC: PROD-N22
	it("unknown id: 404 on GET/PUT/DELETE; cashier 403 and anonymous 401 on writes", async () => {
		for (const [method, body] of [
			["GET", undefined],
			["PUT", { name: "X" }],
			["DELETE", undefined],
		] as const) {
			const res = await call(method, "/99999", body);
			expect(res.status).toBe(404);
			expect(await message(res)).toBe("Category not found");
		}
		const { id } = await data(await call("POST", "", { name: "Guarded" }));
		const writes = [
			["POST", "", { name: "Nope" }],
			["PUT", `/${id}`, { name: "Nope" }],
			["DELETE", `/${id}`, undefined],
		] as const;
		for (const [method, path, body] of writes) {
			const init = (cookie: string) => ({
				method,
				headers: { Cookie: cookie, "Content-Type": "application/json" },
				body: body && JSON.stringify(body),
			});
			const url = `${API}/categories${path}`;
			expect((await SELF.fetch(url, init(cashier))).status).toBe(403);
			expect((await SELF.fetch(url, init(""))).status).toBe(401);
		}
		expect((await data(await call("GET", `/${id}`))).name).toBe("Guarded");
		expect(await actions(id, "UPDATE")).toBe(0);
		expect(await actions(id, "DELETE")).toBe(0);
	});
});
