/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "cashier" | "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), 1, ?, ?)",
		)
		.bind(id, role, `${id}@example.com`, role, role, now, now)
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

describe("PUT /promotions/:id and promotion validation", () => {
	let mgr = "";
	let cashier = "";
	const call = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}/promotions${path}`, {
			method,
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const make = async (body: object = {}) =>
		(
			(await (
				await call("POST", "", mgr, {
					name: "Diskon",
					discountType: "percentage",
					discountValue: 10,
					...body,
				})
			).json()) as { data: { id: string } }
		).data.id;
	const logs = async (entityId: string, action: string, wait = true) => {
		for (let i = 0; i < (wait ? 50 : 5); i++) {
			const n = (
				await db()
					.prepare(
						"SELECT COUNT(*) AS n FROM activity_logs WHERE entity_id = ? AND action_type = ?",
					)
					.bind(entityId, action)
					.first<{ n: number }>()
			)?.n;
			if (n) return n;
			await new Promise((r) => setTimeout(r, 20));
		}
		return 0;
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedUser("mgr-pr", "manager");
		cashier = await seedUser("csh-pr", "cashier");
	});

	it("edits fields, stores min/max amounts and logs UPDATE", async () => {
		const id = await make();
		const res = await call("PUT", `/${id}`, mgr, {
			name: "Diskon Baru",
			discountValue: 20,
			maxDiscountAmount: 15000,
			minOrderAmount: 50000,
		});
		expect(res.status).toBe(200);
		expect(((await res.json()) as { data: unknown }).data).toMatchObject({
			id,
			name: "Diskon Baru",
			discountType: "percentage",
			discountValue: 20,
			maxDiscountAmount: 15000,
			minOrderAmount: 50000,
			isActive: true,
		});
		const list = (await (await call("GET", "", mgr)).json()) as {
			data: Array<{ id: string; name: string }>;
		};
		expect(list.data.find((p) => p.id === id)?.name).toBe("Diskon Baru");
		expect(await logs(id, "UPDATE")).toBe(1);
	});

	it("toggles isActive off and on, clears maxDiscountAmount with null", async () => {
		const id = await make({ maxDiscountAmount: 5000 });
		const off = (await (
			await call("PUT", `/${id}`, mgr, { isActive: false })
		).json()) as { data: { isActive: boolean; maxDiscountAmount: number } };
		expect(off.data).toMatchObject({
			isActive: false,
			maxDiscountAmount: 5000,
		});
		const on = (await (
			await call("PUT", `/${id}`, mgr, {
				isActive: true,
				maxDiscountAmount: null,
			})
		).json()) as { data: { isActive: boolean; maxDiscountAmount: null } };
		expect(on.data).toMatchObject({ isActive: true, maxDiscountAmount: null });
	});

	it("unknown or deleted id: PUT and DELETE return 404, DELETE logs nothing", async () => {
		expect((await call("PUT", "/nope", mgr, { name: "x" })).status).toBe(404);
		expect((await call("DELETE", "/nope", mgr)).status).toBe(404);
		expect(await logs("nope", "DELETE", false)).toBe(0);

		const id = await make();
		expect((await call("DELETE", `/${id}`, mgr)).status).toBe(200);
		expect(await logs(id, "DELETE")).toBe(1);
		expect((await call("DELETE", `/${id}`, mgr)).status).toBe(404);
		expect((await call("PUT", `/${id}`, mgr, { name: "x" })).status).toBe(404);
		await new Promise((r) => setTimeout(r, 100));
		expect(await logs(id, "DELETE")).toBe(1);
	});

	it("rejects percentage above 100 on POST and PUT, allows 100 and fixed above 100", async () => {
		const bad = await call("POST", "", mgr, {
			name: "x",
			discountType: "percentage",
			discountValue: 101,
		});
		expect(bad.status).toBe(400);
		expect(
			(
				(await bad.json()) as {
					details: { fieldErrors: { discountValue: string[] } };
				}
			).details.fieldErrors.discountValue,
		).toHaveLength(1);
		expect(
			(
				await call("POST", "", mgr, {
					name: "x",
					discountType: "percentage",
					discountValue: 100,
				})
			).status,
		).toBe(201);
		expect(
			(
				await call("POST", "", mgr, {
					name: "x",
					discountType: "fixed",
					discountValue: 5000,
				})
			).status,
		).toBe(201);

		const pct = await make();
		expect(
			(await call("PUT", `/${pct}`, mgr, { discountValue: 101 })).status,
		).toBe(400);
		const fixed = await make({ discountType: "fixed", discountValue: 5000 });
		// switching a fixed 5000 promo to percentage keeps the stored value: rejected
		expect(
			(await call("PUT", `/${fixed}`, mgr, { discountType: "percentage" }))
				.status,
		).toBe(400);
		expect(
			(await call("PUT", `/${fixed}`, mgr, { discountValue: 9000 })).status,
		).toBe(200);
	});

	it("rejects invalid PUT bodies", async () => {
		const id = await make();
		for (const body of [
			{},
			{ discountValue: 0 },
			{ discountValue: -5 },
			{ discountValue: 1.5 },
			{ name: "" },
			{ discountType: "bogus" },
			{ minOrderAmount: -1 },
			{ isActive: "yes" },
			{ unknown: 1 },
		])
			expect((await call("PUT", `/${id}`, mgr, body)).status).toBe(400);
		const bad = await SELF.fetch(`${API}/promotions/${id}`, {
			method: "PUT",
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: "{not json",
		});
		expect(bad.status).toBe(400);
	});

	it("cashier gets 403 on PUT and DELETE, record untouched", async () => {
		const id = await make();
		expect(
			(await call("PUT", `/${id}`, cashier, { name: "hack" })).status,
		).toBe(403);
		expect((await call("DELETE", `/${id}`, cashier)).status).toBe(403);
		const list = (await (await call("GET", "", cashier)).json()) as {
			data: Array<{ id: string; name: string }>;
		};
		expect(list.data.find((p) => p.id === id)?.name).toBe("Diskon");
	});

	it("unauthenticated PUT returns 401", async () => {
		const res = await SELF.fetch(`${API}/promotions/x`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ name: "x" }),
		});
		expect(res.status).toBe(401);
	});
});
