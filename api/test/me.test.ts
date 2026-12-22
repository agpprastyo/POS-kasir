/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions } from "@pos-kasir/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const BASE = "http://localhost:8787";
const get = (path: string, cookie?: string) =>
	SELF.fetch(`${BASE}${path}`, { headers: cookie ? { Cookie: cookie } : {} });
const mkRole = (id: string, perms: string[]) =>
	(env as Env).DB.prepare(
		"INSERT INTO roles (id, name, permissions, is_system) VALUES (?, ?, ?, 0)",
	)
		.bind(id, id, JSON.stringify(perms))
		.run();

// PNTC: AUTH-P34 AUTH-N76
describe("GET /api/v1/me (#357)", () => {
	beforeAll(async () => {
		await applyD1Migrations(
			(env as TestEnv).DB,
			(env as TestEnv).TEST_MIGRATIONS,
		);
	});

	it("AUTH-N76 without a session is 401", async () => {
		expect((await get("/api/v1/me")).status).toBe(401);
	});

	it("AUTH-P34 returns the own role and permissions, nothing else", async () => {
		await mkRole("role-gudang", ["product.write", "report.view"]);
		const cookie = await seedAndSignIn("gudang", "gudang", {
			roleId: "role-gudang",
		});
		const res = await get("/api/v1/me", cookie);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as { data: Record<string, unknown> };
		expect(data).toEqual({
			id: "gudang",
			name: "gudang",
			email: "gudang@example.com",
			role: "role-gudang",
			roleId: "role-gudang",
			permissions: ["product.write", "report.view"],
			isSuperAdmin: false,
		});
	});

	it("AUTH-P34 super admin gets isSuperAdmin and the preset permissions", async () => {
		const cookie = await seedAndSignIn("boss", "super_admin", {
			roleId: "role-super-admin",
		});
		const { data } = (await (await get("/api/v1/me", cookie)).json()) as {
			data: { isSuperAdmin: boolean; role: string; permissions: string[] };
		};
		expect(data.isSuperAdmin).toBe(true);
		expect(data.role).toBe("super_admin");
		expect(data.permissions).toEqual(
			expect.arrayContaining(builtinRolePermissions.super_admin as string[]),
		);
	});

	it("keeps the /auth/get-session shape unchanged (no permissions field added)", async () => {
		const cookie = await seedAndSignIn("shape", "cashier");
		const res = await get("/api/auth/get-session", cookie);
		const body = (await res.json()) as { user: Record<string, unknown> };
		expect(body.user).not.toHaveProperty("permissions");
		expect(body.user).not.toHaveProperty("isSuperAdmin");
	});
});
