/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;

describe("roles CRUD edge cases", () => {
	let admin = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`http://localhost:8787/api/v1/roles${path}`, {
			method,
			headers: {
				Cookie: admin,
				Origin: "http://localhost:5173",
				"Content-Type": "application/json",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const mkRole = async (name: string) => {
		const res = await call("POST", "", { name, permissions: ["product.read"] });
		expect(res.status).toBe(201);
		return ((await res.json()) as { data: { id: string } }).data.id;
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT INTO roles (id, name, permissions, is_system) VALUES ('role-rc', 'RcAdmin', ?, 0)",
			)
			.bind(JSON.stringify(["role.manage", "product.read", "product.create"]))
			.run();
		admin = await seedAndSignIn("adm-rc", "admin", {
			name: "Adm",
			roleId: "role-rc",
		});
	});

	it("POST validates body", async () => {
		expect((await call("POST", "", { permissions: [] })).status).toBe(400);
		expect(
			(await call("POST", "", { name: "x", permissions: ["nope"] })).status,
		).toBe(400);
	});

	it("POST rejects duplicate name with 409", async () => {
		await mkRole("Dup");
		const res = await call("POST", "", {
			name: "Dup",
			permissions: ["product.read"],
		});
		expect(res.status).toBe(409);
	});

	it("PUT validates, 404s, and blocks reserved name", async () => {
		const id = await mkRole("Edit");
		expect((await call("PUT", `/${id}`, { name: "" })).status).toBe(400);
		expect((await call("PUT", "/missing", { name: "Z" })).status).toBe(404);
		expect((await call("PUT", `/${id}`, { name: "super_admin" })).status).toBe(
			400,
		);
	});

	it("PUT renames, changes permissions and detects name conflict", async () => {
		const a = await mkRole("RoleA");
		await mkRole("RoleB");
		const ok = await call("PUT", `/${a}`, {
			name: "RoleA2",
			permissions: ["product.read", "product.create"],
		});
		expect(ok.status).toBe(200);
		const body = (await ok.json()) as {
			data: { name: string; permissions: string[] };
		};
		expect(body.data.name).toBe("RoleA2");
		expect(body.data.permissions).toContain("product.create");
		expect((await call("PUT", `/${a}`, { name: "RoleB" })).status).toBe(409);
	});

	it("PUT refuses to modify the super admin role", async () => {
		await db()
			.prepare(
				"INSERT INTO roles (id, name, permissions, is_system) VALUES ('r-sa', 'super_admin', '[]', 1)",
			)
			.run()
			.catch(() => undefined);
		const res = await call("PUT", "/r-sa", { name: "other" });
		expect([403, 404]).toContain(res.status);
	});

	it("DELETE 404, system role 403, in-use 409, and success", async () => {
		expect((await call("DELETE", "/missing")).status).toBe(404);
		await db()
			.prepare(
				"INSERT INTO roles (id, name, permissions, is_system) VALUES ('r-sys', 'SysRole', '[]', 1)",
			)
			.run();
		expect((await call("DELETE", "/r-sys")).status).toBe(403);

		const used = await mkRole("Used");
		await seedAndSignIn("u-used", "cashier", { name: "u" });
		await db()
			.prepare("UPDATE user SET role_id = ? WHERE id = 'u-used'")
			.bind(used)
			.run();
		expect((await call("DELETE", `/${used}`)).status).toBe(409);

		const free = await mkRole("Free");
		expect((await call("DELETE", `/${free}`)).status).toBe(200);
		expect((await call("DELETE", `/${free}`)).status).toBe(404);
	});
});
