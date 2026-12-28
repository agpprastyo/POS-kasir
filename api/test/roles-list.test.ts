/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const call = (method: string, path: string, cookie: string, body?: unknown) =>
	SELF.fetch(`http://localhost:8787/api/v1${path}`, {
		method,
		headers: {
			Cookie: cookie,
			Origin: "http://localhost:5173",
			...(body ? { "Content-Type": "application/json" } : {}),
		},
		...(body ? { body: JSON.stringify(body) } : {}),
	});
const mkRole = (id: string, perms: string[]) =>
	(env as Env).DB.prepare(
		"INSERT INTO roles (id, name, permissions, is_system) VALUES (?, ?, ?, 0)",
	)
		.bind(id, id, JSON.stringify(perms))
		.run();

// PNTC: AUTH-P35 AUTH-N78
describe("GET /api/v1/roles read access (#357)", () => {
	beforeAll(async () => {
		await applyD1Migrations(
			(env as TestEnv).DB,
			(env as TestEnv).TEST_MIGRATIONS,
		);
	});

	it("AUTH-P35 user create/update/delete alone lists roles but cannot change them or read /roles/permissions", async () => {
		await mkRole("role-um", [
			"user.create",
			"user.update",
			"user.delete",
			"user.read",
		]);
		const cookie = await seedAndSignIn("um", "um", { roleId: "role-um" });

		const list = await call("GET", "/roles", cookie);
		expect(list.status).toBe(200);
		const { data } = (await list.json()) as { data: { name: string }[] };
		expect(data.map((r) => r.name)).toEqual(
			expect.arrayContaining(["super_admin", "role-um"]),
		);

		expect((await call("GET", "/roles/permissions", cookie)).status).toBe(403);
		expect(
			(await call("POST", "/roles", cookie, { name: "x", permissions: [] }))
				.status,
		).toBe(403);
		expect(
			(await call("PUT", "/roles/role-um", cookie, { name: "y" })).status,
		).toBe(403);
		expect((await call("DELETE", "/roles/role-um", cookie)).status).toBe(403);
	});

	it("AUTH-N78 a role with neither role.manage nor user create/update/delete gets 403", async () => {
		await mkRole("role-uv", ["user.read", "report.view"]);
		const cookie = await seedAndSignIn("uv", "uv", { roleId: "role-uv" });
		expect((await call("GET", "/roles", cookie)).status).toBe(403);
	});

	it("role.manage alone still lists roles", async () => {
		await mkRole("role-rm", ["role.manage"]);
		const cookie = await seedAndSignIn("rm", "rm", { roleId: "role-rm" });
		expect((await call("GET", "/roles", cookie)).status).toBe(200);
	});
});
