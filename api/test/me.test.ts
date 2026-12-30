/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions } from "@lokakas/shared";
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
		await mkRole("role-gudang", [
			"product.create",
			"product.update",
			"report.view",
		]);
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
			permissions: ["product.create", "product.update", "report.view"],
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
			expect.arrayContaining(
				(builtinRolePermissions.super_admin as string[]).filter(
					(p) => p !== "activity_log.export",
				),
			),
		);
	});

	it("keeps the /auth/get-session shape unchanged (no permissions field added)", async () => {
		const cookie = await seedAndSignIn("shape", "cashier");
		const res = await get("/api/auth/get-session", cookie);
		const body = (await res.json()) as { user: Record<string, unknown> };
		expect(body.user).not.toHaveProperty("permissions");
		expect(body.user).not.toHaveProperty("isSuperAdmin");
	});

	it("AUTH-P34 permissions are read fresh: editing the role shows up on the next call", async () => {
		await mkRole("role-fresh", ["product.create", "product.update"]);
		const cookie = await seedAndSignIn("fresh", "fresh", {
			roleId: "role-fresh",
		});
		const read = async () =>
			(
				(await (await get("/api/v1/me", cookie)).json()) as {
					data: { permissions: string[] };
				}
			).data.permissions;
		expect(await read()).toEqual(["product.create", "product.update"]);
		await (env as Env).DB.prepare(
			"UPDATE roles SET permissions = ? WHERE id = 'role-fresh'",
		)
			.bind(JSON.stringify(["report.view"]))
			.run();
		expect(await read()).toEqual(["report.view"]);
	});

	it("AUTH-N76 a deactivated account gets 403", async () => {
		const cookie = await seedAndSignIn("gone", "cashier");
		await (env as Env).DB.prepare(
			"UPDATE user SET is_active = 0 WHERE id = 'gone'",
		).run();
		expect((await get("/api/v1/me", cookie)).status).toBe(403);
	});

	it("AUTH-N76 a user whose role row is gone gets 403", async () => {
		await mkRole("role-temp", []);
		const cookie = await seedAndSignIn("orphan", "temp", {
			roleId: "role-temp",
		});
		await (env as Env).DB.prepare("PRAGMA foreign_keys = OFF").run();
		await (env as Env).DB.prepare(
			"DELETE FROM roles WHERE id = 'role-temp'",
		).run();
		expect((await get("/api/v1/me", cookie)).status).toBe(403);
	});
});
