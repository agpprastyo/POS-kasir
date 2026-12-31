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

	it("enforces RBAC (403) and handles GET/PUT for /midtrans, /smtp, and /notifications", async () => {
		expect((await call("GET", "/midtrans", cashier)).status).toBe(403);
		expect((await call("PUT", "/midtrans", cashier, {})).status).toBe(403);
		expect((await call("GET", "/smtp", cashier)).status).toBe(403);
		expect((await call("PUT", "/smtp", cashier, {})).status).toBe(403);
		expect((await call("GET", "/notifications", cashier)).status).toBe(403);
		expect((await call("PUT", "/notifications", cashier, {})).status).toBe(403);

		// /midtrans
		expect((await call("GET", "/midtrans", admin)).status).toBe(200);
		expect(
			(await call("PUT", "/midtrans", admin, { isProduction: "yes" })).status,
		).toBe(400);
		const midPut = await call("PUT", "/midtrans", admin, {
			isProduction: false,
			serverKey: "SB-Mid-server-test-key",
		});
		expect(midPut.status).toBe(200);
		const midGet = (await (await call("GET", "/midtrans", admin)).json()) as {
			data: { serverKeySet: boolean; source: string };
		};
		expect(midGet.data.serverKeySet).toBe(true);
		expect(midGet.data.source).toBe("db");

		// /smtp
		expect((await call("GET", "/smtp", admin)).status).toBe(200);
		expect((await call("PUT", "/smtp", admin, { port: "bad" })).status).toBe(
			400,
		);
		const smtpPut = await call("PUT", "/smtp", admin, {
			host: "smtp.example.com",
			port: 587,
			secure: false,
			username: "user@example.com",
			password: "secret-password",
			fromEmail: "noreply@example.com",
			fromName: "LokaKas",
		});
		expect(smtpPut.status).toBe(200);

		// /notifications
		expect((await call("GET", "/notifications", admin)).status).toBe(200);
		expect(
			(await call("PUT", "/notifications", admin, { sendHour: 99 })).status,
		).toBe(400);
		const notifPut = await call("PUT", "/notifications", admin, {
			enabled: true,
			sendHour: 8,
			emailEnabled: true,
			emailRecipients: ["owner@example.com"],
			telegramEnabled: false,
			includeSales: true,
			includeLowStock: true,
			includeShifts: true,
		});
		expect(notifPut.status).toBe(200);
	});

	it("returns 403 for cashier and 400 when no notification channel is configured", async () => {
		expect(
			(await call("POST", "/notifications/test", cashier, {})).status,
		).toBe(403);
		const putOff = await call("PUT", "/notifications", admin, {
			enabled: false,
			sendHour: 8,
			emailEnabled: false,
			emailRecipients: [],
			telegramEnabled: false,
			includeSales: true,
			includeLowStock: true,
			includeShifts: true,
		});
		expect(putOff.status).toBe(200);
		const res = await call("POST", "/notifications/test", admin, {});
		expect(res.status).toBe(400);
	});
});
