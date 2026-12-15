/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import {
	brandingSettings,
	logoUpload,
	printerSettings,
} from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "admin" | "manager") {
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

describe("settings bodies follow the shared schemas", () => {
	let admin = "";
	let mgr = "";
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
	const data = async (res: Response) =>
		((await res.json()) as { data: unknown }).data;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedUser("adm-st", "admin");
		mgr = await seedUser("mgr-st", "manager");
	});

	it("branding: PUT stores the body as is (unknown keys kept), GET returns it", async () => {
		const body = { app_name: "Toko", storeName: "Toko", theme: "dark" };
		const put = await send("PUT", "/branding", admin, body);
		expect(put.status).toBe(200);
		expect(await data(put)).toEqual(body);
		const got = await data(await send("GET", "/branding", mgr));
		expect(brandingSettings.parse(got)).toEqual(body);
	});

	it("branding: non-object or wrong field type is rejected 400", async () => {
		for (const bad of [null, [], "x", { app_name: 1 }, { storeName: {} }])
			expect((await send("PUT", "/branding", admin, bad)).status).toBe(400);
	});

	it("printer: PUT stores the body, default GET parses, bad body is 400", async () => {
		const first = await data(await send("GET", "/printer", mgr));
		expect(printerSettings.parse(first)).toEqual({
			mode: "web_bluetooth",
			paperWidth: 58,
		});
		const body = {
			connection: "bt://",
			paper_width: "80mm",
			auto_print: true,
			print_method: "FE",
		};
		const put = await send("PUT", "/printer", admin, body);
		expect(put.status).toBe(200);
		expect(await data(put)).toEqual(body);
		expect(
			printerSettings.parse(await data(await send("GET", "/printer", mgr))),
		).toEqual(body);
		for (const bad of [
			null,
			[],
			{ paper_width: "100mm" },
			{ print_method: "XX" },
			{ auto_print: "yes" },
		])
			expect((await send("PUT", "/printer", admin, bad)).status).toBe(400);
	});

	it("settings writes stay admin only", async () => {
		expect((await send("PUT", "/branding", mgr, {})).status).toBe(403);
		expect((await send("PUT", "/printer", mgr, {})).status).toBe(403);
	});

	it("logo upload data matches logoUpload", async () => {
		const form = new FormData();
		form.append(
			"logo",
			new File([new Uint8Array([1, 2, 3])], "l.png", { type: "image/png" }),
		);
		const res = await SELF.fetch(`${API}/settings/branding/logo`, {
			method: "POST",
			headers: { Cookie: admin, Origin: "http://localhost:5173" },
			body: form,
		});
		expect(res.status).toBe(200);
		expect(logoUpload.parse(await data(res)).logoUrl).toMatch(
			/^\/api\/v1\/assets\/branding\/logo-/,
		);
	});
});
