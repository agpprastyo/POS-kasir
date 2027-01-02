/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("settings extra routes and edge cases", () => {
	let admin = "";
	let manager = "";

	const send = (method: string, path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}/settings${path}`, {
			method,
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("adm-stx", "admin");
		manager = await seedAndSignIn("mgr-stx", "manager");
	});

	it("branding logo upload rejects missing file, bad type, and manager", async () => {
		const emptyForm = new FormData();
		expect(
			(
				await SELF.fetch(`${API}/settings/branding/logo`, {
					method: "POST",
					headers: { Cookie: admin, Origin: "http://localhost:5173" },
					body: emptyForm,
				})
			).status,
		).toBe(400);

		const badForm = new FormData();
		badForm.append(
			"logo",
			new File([new Uint8Array([1, 2, 3])], "x.txt", { type: "text/plain" }),
		);
		expect(
			(
				await SELF.fetch(`${API}/settings/branding/logo`, {
					method: "POST",
					headers: { Cookie: admin, Origin: "http://localhost:5173" },
					body: badForm,
				})
			).status,
		).toBe(400);

		expect(
			(
				await SELF.fetch(`${API}/settings/branding/logo`, {
					method: "POST",
					headers: { Cookie: manager, Origin: "http://localhost:5173" },
					body: emptyForm,
				})
			).status,
		).toBe(403);
	});

	it("branding handles cache hit, app_logo activity detail, and invalid JSON fallback", async () => {
		const first = await send("GET", "/branding", admin);
		expect(first.status).toBe(200);
		const second = await send("GET", "/branding", admin);
		expect(second.status).toBe(200);

		const withLogo = await send("PUT", "/branding", admin, {
			storeName: "Toko Logo",
			app_logo: "/api/v1/assets/branding/logo-1.png",
		});
		expect(withLogo.status).toBe(200);

		const noLogo = await send("PUT", "/branding", admin, {
			storeName: "Toko Logo",
			app_logo: "",
		});
		expect(noLogo.status).toBe(200);

		await (env as TestEnv).KV.delete("settings:default:branding");
		await db()
			.prepare(
				"INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES ('default', 'branding', '{bad-json')",
			)
			.run();
		const fallback = await send("GET", "/branding", admin);
		expect(fallback.status).toBe(200);
	});

	it("printer handles cache hit and invalid JSON fallback", async () => {
		await (env as TestEnv).KV.delete("settings:default:printer");
		await db()
			.prepare(
				"INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES ('default', 'printer', '{bad-json')",
			)
			.run();
		const fallback = await send("GET", "/printer", admin);
		expect(fallback.status).toBe(200);
		const cached = await send("GET", "/printer", admin);
		expect(cached.status).toBe(200);
	});

	it("backup settings: default GET, validation 400, PUT, corrupt JSON fallback, RBAC 403", async () => {
		expect((await send("GET", "/backup", manager)).status).toBe(403);
		expect((await send("PUT", "/backup", manager, {})).status).toBe(403);

		const def = await send("GET", "/backup", admin);
		expect(def.status).toBe(200);

		expect((await send("PUT", "/backup", admin, "bad")).status).toBe(400);

		const body = ((await def.json()) as { data: Record<string, unknown> }).data;
		const put = await send("PUT", "/backup", admin, body);
		expect(put.status).toBe(200);

		await db()
			.prepare(
				"INSERT OR REPLACE INTO settings (workspace_id, key, value) VALUES ('default', 'backup', '{bad-json')",
			)
			.run();
		expect((await send("GET", "/backup", admin)).status).toBe(200);
	});

	it("general settings: default GET, validation 400, PUT, RBAC 403", async () => {
		expect((await send("GET", "/general", manager)).status).toBe(403);
		expect((await send("PUT", "/general", manager, {})).status).toBe(403);

		const def = await send("GET", "/general", admin);
		expect(def.status).toBe(200);

		expect((await send("PUT", "/general", admin, { appName: "" })).status).toBe(
			400,
		);
		const put = await send("PUT", "/general", admin, {
			appName: "Warung Maju",
			timezone: "Asia/Jakarta",
		});
		expect(put.status).toBe(200);
		const got = await send("GET", "/general", admin);
		expect(got.status).toBe(200);
		expect(
			((await got.json()) as { data: { appName: string } }).data.appName,
		).toBe("Warung Maju");
	});

	it("midtrans settings: GET env source, PUT set/clear serverKey, validation 400, RBAC 403", async () => {
		expect((await send("GET", "/midtrans", manager)).status).toBe(403);
		expect((await send("PUT", "/midtrans", manager, {})).status).toBe(403);

		const initial = await send("GET", "/midtrans", admin);
		expect(initial.status).toBe(200);
		expect(
			((await initial.json()) as { data: { source: string } }).data.source,
		).toBe("env");

		expect((await send("PUT", "/midtrans", admin, "bad")).status).toBe(400);

		const setKey = await send("PUT", "/midtrans", admin, {
			isProduction: true,
			serverKey: "SB-Mid-server-secret-123",
		});
		expect(setKey.status).toBe(200);
		expect(
			(
				(await setKey.json()) as {
					data: { source: string; isProduction: boolean };
				}
			).data,
		).toMatchObject({ source: "db", isProduction: true });

		const getDb = await send("GET", "/midtrans", admin);
		expect(getDb.status).toBe(200);
		expect(
			((await getDb.json()) as { data: { source: string } }).data.source,
		).toBe("db");

		const cleared = await send("PUT", "/midtrans", admin, {
			isProduction: false,
			clearServerKey: true,
		});
		expect(cleared.status).toBe(200);
		expect(
			((await cleared.json()) as { data: { source: string } }).data.source,
		).toBe("env");
	});

	it("smtp settings and endpoints: RBAC 403, defaults, validation 400, set/clear password", async () => {
		expect((await send("GET", "/smtp", manager)).status).toBe(403);
		expect((await send("PUT", "/smtp", manager, {})).status).toBe(403);
		expect((await send("POST", "/smtp/check-dns", manager)).status).toBe(403);
		expect(
			(await send("POST", "/smtp/test", manager, { to: "a@b.com" })).status,
		).toBe(403);

		expect((await send("GET", "/smtp", admin)).status).toBe(200);
		expect((await send("POST", "/smtp/check-dns", admin)).status).toBe(400);
		expect(
			(await send("POST", "/smtp/test", admin, { to: "bad" })).status,
		).toBe(400);
		expect(
			(await send("POST", "/smtp/test", admin, { to: "owner@example.com" }))
				.status,
		).toBe(400);

		expect((await send("PUT", "/smtp", admin, "bad")).status).toBe(400);
		const put = await send("PUT", "/smtp", admin, {
			host: "smtp.example.com",
			port: 465,
			secure: true,
			username: "user@example.com",
			password: "smtp-password",
			fromEmail: "noreply@example.com",
			fromName: "LokaKas",
			dkimSelector: "default",
		});
		expect(put.status).toBe(200);
		expect(
			((await put.json()) as { data: { passwordSet: boolean } }).data
				.passwordSet,
		).toBe(true);

		const cleared = await send("PUT", "/smtp", admin, {
			host: "smtp.example.com",
			port: 587,
			secure: false,
			username: "user@example.com",
			clearPassword: true,
			fromEmail: "noreply@example.com",
			fromName: "LokaKas",
			dkimSelector: "default",
		});
		expect(cleared.status).toBe(200);
		expect(
			((await cleared.json()) as { data: { passwordSet: boolean } }).data
				.passwordSet,
		).toBe(false);
	});

	it("notifications settings: RBAC 403, defaults, validation 400, set/clear token", async () => {
		expect((await send("GET", "/notifications", manager)).status).toBe(403);
		expect((await send("PUT", "/notifications", manager, {})).status).toBe(403);

		expect((await send("GET", "/notifications", admin)).status).toBe(200);
		expect((await send("PUT", "/notifications", admin, "bad")).status).toBe(
			400,
		);

		const put = await send("PUT", "/notifications", admin, {
			enabled: true,
			sendHour: 21,
			emailEnabled: false,
			emailRecipients: ["owner@example.com"],
			telegramEnabled: true,
			telegramBotToken: "123:abc",
			telegramChatId: "999",
			includeSales: true,
			includeLowStock: true,
			includeShifts: true,
		});
		expect(put.status).toBe(200);
		expect(
			((await put.json()) as { data: { telegramBotTokenSet: boolean } }).data
				.telegramBotTokenSet,
		).toBe(true);

		const cleared = await send("PUT", "/notifications", admin, {
			enabled: false,
			sendHour: 20,
			emailEnabled: false,
			emailRecipients: [],
			telegramEnabled: false,
			clearTelegramBotToken: true,
			telegramChatId: "",
			includeSales: false,
			includeLowStock: false,
			includeShifts: false,
		});
		expect(cleared.status).toBe(200);
		expect(
			((await cleared.json()) as { data: { telegramBotTokenSet: boolean } })
				.data.telegramBotTokenSet,
		).toBe(false);
	});

	it("tax settings: default GET, validation 400, valid PUT, RBAC 403", async () => {
		expect((await send("PUT", "/tax", manager, {})).status).toBe(403);
		expect((await send("GET", "/tax", manager)).status).toBe(200);
		expect((await send("PUT", "/tax", admin, "bad")).status).toBe(400);

		const put = await send("PUT", "/tax", admin, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: false,
			serviceChargeEnabled: false,
			serviceChargePercent: 0,
		});
		expect(put.status).toBe(200);
	});
});
