/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("expenses API", () => {
	let admin = "";
	let cashier = "";
	const call = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}/expenses${path}`, {
			method,
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("admin-exp", "admin", { name: "Admin" });
		cashier = await seedAndSignIn("cash-exp", "cashier", { name: "Cashier" });
	});

	it("rejects unauthorized access (403) and invalid payloads (400)", async () => {
		expect((await call("GET", "", cashier)).status).toBe(403);
		expect(
			(
				await call("POST", "", cashier, {
					date: "2026-12-01",
					category: "Listrik",
					amount: 50000,
				})
			).status,
		).toBe(403);
		expect((await call("DELETE", "/any-id", cashier)).status).toBe(403);

		expect(
			(
				await call("POST", "", admin, {
					date: "not-a-date",
					category: "",
					amount: -1,
				})
			).status,
		).toBe(400);
	});

	it("creates, filters by date range with total sum, and deletes (200/404)", async () => {
		const r1 = await call("POST", "", admin, {
			date: "2026-12-01",
			category: "Listrik",
			amount: 100000,
			note: "Token PLN",
		});
		expect(r1.status).toBe(201);
		const e1 = (await r1.json()) as { data: { id: string } };

		const r2 = await call("POST", "", admin, {
			date: "2026-12-15",
			category: "Air",
			amount: 50000,
		});
		expect(r2.status).toBe(201);

		const allRes = await call("GET", "", admin);
		expect(allRes.status).toBe(200);
		const all = (await allRes.json()) as {
			data: { expenses: Array<{ id: string }>; total: number };
		};
		expect(all.data.total).toBe(150000);
		expect(all.data.expenses.length).toBe(2);

		const filteredRes = await call(
			"GET",
			"?start=2026-12-10&end=2026-12-31",
			admin,
		);
		expect(filteredRes.status).toBe(200);
		const filtered = (await filteredRes.json()) as {
			data: { expenses: Array<{ id: string }>; total: number };
		};
		expect(filtered.data.total).toBe(50000);
		expect(filtered.data.expenses.length).toBe(1);

		expect((await call("DELETE", "/no-such-id", admin)).status).toBe(404);
		expect((await call("DELETE", `/${e1.data.id}`, admin)).status).toBe(200);
	});
});
