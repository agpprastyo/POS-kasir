/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("suppliers API", () => {
	let admin = "";
	let cashier = "";
	const call = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}/suppliers${path}`, {
			method,
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("admin-sup", "admin", { name: "Admin" });
		cashier = await seedAndSignIn("cash-sup", "cashier", { name: "Cashier" });
	});

	it("rejects unauthorized writes (403) and invalid payloads (400)", async () => {
		expect((await call("POST", "", cashier, { name: "PT Kopi" })).status).toBe(
			403,
		);
		expect((await call("DELETE", "/any-id", cashier)).status).toBe(403);

		expect(
			(
				await call("POST", "", admin, {
					name: "PT Kopi",
					email: "not-an-email",
				})
			).status,
		).toBe(400);
	});

	it("creates, rejects duplicate (409), lists, and deletes (200/404)", async () => {
		const res = await call("POST", "", admin, {
			name: "PT Nusantara",
			phone: "08123456789",
			email: "sales@nusantara.id",
			address: "Jakarta",
		});
		expect(res.status).toBe(201);
		const created = (await res.json()) as { data: { id: string } };

		expect(
			(await call("POST", "", admin, { name: "PT Nusantara" })).status,
		).toBe(409);

		const list = await call("GET", "", admin);
		expect(list.status).toBe(200);
		const listJson = (await list.json()) as { data: Array<{ id: string }> };
		expect(listJson.data.some((s) => s.id === created.data.id)).toBe(true);

		expect((await call("DELETE", "/no-such-id", admin)).status).toBe(404);
		expect((await call("DELETE", `/${created.data.id}`, admin)).status).toBe(
			200,
		);
	});
});
