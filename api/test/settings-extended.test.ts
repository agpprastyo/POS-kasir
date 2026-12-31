/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("settings extended routes (/backup, /general, /tax)", () => {
	let admin = "";
	let cashier = "";
	const call = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}/settings${path}`, {
			method,
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("admin-setx", "admin", { name: "Admin" });
		cashier = await seedAndSignIn("cash-setx", "cashier", { name: "Cashier" });
	});

	it("enforces admin RBAC (403) on /backup, /general, and PUT /tax", async () => {
		expect((await call("GET", "/backup", cashier)).status).toBe(403);
		expect((await call("PUT", "/backup", cashier, {})).status).toBe(403);
		expect((await call("GET", "/general", cashier)).status).toBe(403);
		expect((await call("PUT", "/general", cashier, {})).status).toBe(403);
		expect((await call("PUT", "/tax", cashier, {})).status).toBe(403);
		// Cashier can read /tax via pos.use permission
		expect((await call("GET", "/tax", cashier)).status).toBe(200);
	});

	it("general: returns defaults, rejects invalid 400, and round-trips PUT", async () => {
		const def = await call("GET", "/general", admin);
		expect(def.status).toBe(200);
		expect((await call("PUT", "/general", admin, { appName: "" })).status).toBe(
			400,
		);

		const put = await call("PUT", "/general", admin, {
			appName: "Toko Uji",
			timezone: "Asia/Makassar",
		});
		expect(put.status).toBe(200);
		const got = (await (await call("GET", "/general", admin)).json()) as {
			data: { appName: string; timezone: string };
		};
		expect(got.data.appName).toBe("Toko Uji");
		expect(got.data.timezone).toBe("Asia/Makassar");
	});

	it("backup: returns defaults, rejects invalid 400, and round-trips PUT", async () => {
		const def = await call("GET", "/backup", admin);
		expect(def.status).toBe(200);
		expect((await call("PUT", "/backup", admin, { daily: -5 })).status).toBe(
			400,
		);

		const put = await call("PUT", "/backup", admin, {
			daily: 14,
			weekly: 4,
			monthly: 6,
		});
		expect(put.status).toBe(200);
		const got = (await (await call("GET", "/backup", admin)).json()) as {
			data: { daily: number; weekly: number; monthly: number };
		};
		expect(got.data.daily).toBe(14);
	});

	it("tax: returns defaults, rejects invalid 400, and round-trips PUT", async () => {
		const def = await call("GET", "/tax", admin);
		expect(def.status).toBe(200);
		expect(
			(await call("PUT", "/tax", admin, { taxRatePercent: 150 })).status,
		).toBe(400);

		const put = await call("PUT", "/tax", admin, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: false,
			serviceChargeEnabled: true,
			serviceChargePercent: 5,
		});
		expect(put.status).toBe(200);
		const got = (await (await call("GET", "/tax", admin)).json()) as {
			data: { enabled: boolean; taxRatePercent: number };
		};
		expect(got.data.enabled).toBe(true);
		expect(got.data.taxRatePercent).toBe(11);
	});
});
