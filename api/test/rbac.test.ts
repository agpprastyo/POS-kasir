/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions, permissions, role } from "@lokakas/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";
const AUTH = "http://localhost:8787/api/auth";

// Storage is isolated per test in this pool, so seed the super admin in-test.
async function ensureSuper() {
	await db()
		.prepare(
			"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-cashier', 'cashier', '[\"pos.use\",\"data.read\"]', 0)",
		)
		.run();
	await db()
		.prepare(
			"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-manager', 'manager', ?, 0)",
		)
		.bind(JSON.stringify(builtinRolePermissions.manager))
		.run();
	await db()
		.prepare(
			"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-admin', 'admin', ?, 0)",
		)
		.bind(JSON.stringify(builtinRolePermissions.admin))
		.run();
	const existing = await db()
		.prepare("SELECT id FROM user WHERE id = 'rbac-super'")
		.first();
	if (!existing) {
		await seedUser("rbac-super", "super_admin", {
			name: "m",
			roleId: "role-super-admin",
		});
	}
	return signInCookie("rbac-super@example.com");
}

const call = (method: string, path: string, cookie: string, body?: unknown) =>
	SELF.fetch(`${API}${path}`, {
		method,
		headers: {
			Cookie: cookie,
			...(body !== undefined ? { "Content-Type": "application/json" } : {}),
		},
		...(body !== undefined ? { body: JSON.stringify(body) } : {}),
	});
const data = async (res: Response) =>
	((await res.json()) as { data: never }).data;

describe("custom RBAC (#129 stage 1)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	});

	// PNTC: AUTH-P16 + AUTH-N27 (single test: storage does not persist across tests)
	it("AUTH-P16/N27 first sign-up becomes super_admin; second sign-up rejected", async () => {
		const before = await db()
			.prepare("SELECT count(*) AS n FROM user")
			.first<{ n: number }>();
		expect(before?.n).toBe(0);

		const signUp = (email: string) =>
			SELF.fetch(`${AUTH}/sign-up/email`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({
					name: "Owner",
					email,
					password: "password123",
				}),
			});

		const first = await signUp("owner@example.com");
		expect(first.status).toBe(200);
		const firstBody = (await first.json()) as {
			user: { id: string; role: string };
		};
		const superId = firstBody.user.id;
		// #357: user.role (name from roles) stays in auth answers after the column drop
		expect(firstBody.user.role).toBe("super_admin");
		const row = await db()
			.prepare("SELECT role_id FROM user WHERE id = ?")
			.bind(superId)
			.first<{ role_id: string }>();
		expect(row).toMatchObject({
			role_id: "role-super-admin",
		});

		const second = await signUp("late@example.com");
		expect(second.status).toBe(403);
		expect(await second.json()).toMatchObject({
			success: false,
			message: "Registration is closed",
		});

		const signedIn = await SELF.fetch(`${AUTH}/sign-in/email`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				email: "owner@example.com",
				password: "password123",
			}),
		});
		expect(signedIn.status).toBe(200);
		expect(
			((await signedIn.json()) as { user: { role: string } }).user.role,
		).toBe("super_admin");

		const cookie = await signInCookie("owner@example.com");
		const roles = (await data(await call("GET", "/roles", cookie))) as {
			name: string;
			isSystem: boolean;
			permissions: string[];
		}[];
		expect(roles.map((r) => r.name).sort()).toEqual(["super_admin"]);
		for (const r of roles) {
			expect(r.isSystem).toBe(true);
			role.parse(r);
		}
		expect(roles.find((r) => r.name === "super_admin")?.permissions).toEqual(
			permissions.filter((p) => p !== "activity_log.export"),
		);
		expect(await data(await call("GET", "/roles/permissions", cookie))).toEqual(
			[...permissions],
		);
	});

	// PNTC: AUTH-N28
	it("AUTH-N28 super admin cannot demote, deactivate or delete a super admin via API", async () => {
		const superCookie = await ensureSuper();
		const created = await call("POST", "/users", superCookie, {
			name: "Second",
			email: "second@example.com",
			password: "password123",
			roleId: "role-super-admin",
		});
		expect(created.status).toBe(201);
		const secondId = ((await data(created)) as { id: string }).id;

		expect(
			(
				await call("PUT", `/users/${secondId}`, superCookie, {
					roleId: "role-cashier",
				})
			).status,
		).toBe(403);
		expect(
			(
				await call("PUT", "/users/rbac-super", superCookie, {
					roleId: "role-cashier",
				})
			).status,
		).toBe(403);
		expect(
			(await call("POST", `/users/${secondId}/toggle-status`, superCookie))
				.status,
		).toBe(403);
		expect(
			(await call("DELETE", `/users/${secondId}`, superCookie)).status,
		).toBe(403);

		const row = await db()
			.prepare("SELECT role_id, is_active FROM user WHERE id = ?")
			.bind(secondId)
			.first<{ role_id: string; is_active: number }>();
		expect(row).toMatchObject({ role_id: "role-super-admin", is_active: 1 });
	});

	// PNTC: AUTH-N29
	it("AUTH-N29 non-super user create/update/delete holder cannot grant super admin", async () => {
		const superCookie = await ensureSuper();
		const roleRes = await call("POST", "/roles", superCookie, {
			name: "pengelola-user",
			permissions: [
				"user.create",
				"user.update",
				"user.delete",
				"user.read",
				"pos.use",
				"data.read",
			],
		});
		expect(roleRes.status).toBe(201);
		const mgrRoleId = ((await data(roleRes)) as { id: string }).id;

		const create = await call("POST", "/users", superCookie, {
			name: "Mgr",
			email: "mgr2@example.com",
			password: "password123",
			roleId: mgrRoleId,
		});
		expect(create.status).toBe(201);
		const mgrCookie = await signInCookie("mgr2@example.com");

		const grant = await call("POST", "/users", mgrCookie, {
			name: "Sneaky",
			email: "sneaky@example.com",
			password: "password123",
			roleId: "role-super-admin",
		});
		expect(grant.status).toBe(403);

		const okCreate = await call("POST", "/users", mgrCookie, {
			name: "Staff",
			email: "staff@example.com",
			password: "password123",
			roleId: "role-cashier",
		});
		expect(okCreate.status).toBe(201);
	});

	// PNTC: AUTH-P17 / AUTH-N30
	it("AUTH-P17/N30 custom role permissions gate endpoints", async () => {
		const superCookie = await ensureSuper();
		const mkRole = async (name: string, perms: string[]) => {
			const res = await call("POST", "/roles", superCookie, {
				name,
				permissions: perms,
			});
			expect(res.status).toBe(201);
			return ((await data(res)) as { id: string }).id;
		};
		const mkUser = async (email: string, roleId: string) => {
			const res = await call("POST", "/users", superCookie, {
				name: "U",
				email,
				password: "password123",
				roleId,
			});
			expect(res.status).toBe(201);
			return signInCookie(email);
		};

		const emptyCookie = await mkUser(
			"kosong@example.com",
			await mkRole("tanpa-izin", []),
		);
		expect((await call("GET", "/products", emptyCookie)).status).toBe(403);
		expect(
			(
				await call("POST", "/products", emptyCookie, {
					name: "X",
					price: 1000,
				})
			).status,
		).toBe(403);

		const writerCookie = await mkUser(
			"penulis@example.com",
			await mkRole("penulis-produk", ["product.create", "product.update"]),
		);
		const created = await call("POST", "/products", writerCookie, {
			name: "Produk RBAC",
			price: 1000,
		});
		expect(created.status).toBe(201);
		// product.create+update does not imply product.delete
		const productId = ((await data(created)) as { id: string }).id;
		expect(
			(await call("DELETE", `/products/${productId}`, writerCookie)).status,
		).toBe(403);
	});

	// PNTC: AUTH-N31 / AUTH-P18
	it("AUTH-N31/P18 system roles cannot be deleted; roles in use cannot be deleted", async () => {
		const superCookie = await ensureSuper();
		expect(
			(await call("DELETE", "/roles/role-super-admin", superCookie)).status,
		).toBe(403);
		expect(
			(
				await call("PUT", "/roles/role-super-admin", superCookie, {
					permissions: [],
				})
			).status,
		).toBe(403);

		const roleRes = await call("POST", "/roles", superCookie, {
			name: "sementara",
			permissions: [],
		});
		expect(roleRes.status).toBe(201);
		const freeId = ((await data(roleRes)) as { id: string }).id;
		const rename = await call("PUT", `/roles/${freeId}`, superCookie, {
			name: "sementara-baru",
		});
		expect(rename.status).toBe(200);

		const userRes = await call("POST", "/users", superCookie, {
			name: "U",
			email: "inuse@example.com",
			password: "password123",
			roleId: freeId,
		});
		expect(userRes.status).toBe(201);
		expect((await call("DELETE", `/roles/${freeId}`, superCookie)).status).toBe(
			409,
		);

		const unusedRes = await call("POST", "/roles", superCookie, {
			name: "bebas",
			permissions: [],
		});
		const unusedId = ((await data(unusedRes)) as { id: string }).id;
		expect(
			(await call("DELETE", `/roles/${unusedId}`, superCookie)).status,
		).toBe(200);
	});

	// PNTC: AUTH-P19
	it("AUTH-P19 concurrent first sign-ups produce exactly one super_admin", async () => {
		const signUp = (email: string, password = "password123") =>
			SELF.fetch(`${AUTH}/sign-up/email`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ name: "Owner", email, password }),
			});

		// A rejected sign-up releases the bootstrap claim for a retry.
		const bad = await signUp("weak@example.com", "x");
		expect(bad.status).toBeGreaterThanOrEqual(400);
		const claim = await db()
			.prepare("SELECT key FROM settings WHERE key = 'bootstrap_claimed'")
			.first();
		expect(claim).toBeNull();

		const [a, b] = await Promise.all([
			signUp("race-a@example.com"),
			signUp("race-b@example.com"),
		]);
		expect([a.status, b.status].sort()).toEqual([200, 403]);

		const row = await db()
			.prepare(
				"SELECT count(*) AS n FROM user WHERE role_id = 'role-super-admin'",
			)
			.first<{ n: number }>();
		expect(row?.n).toBe(1);
	});

	// PNTC: AUTH-N33
	it("AUTH-N33 non-super cannot assign or widen roles beyond own permissions", async () => {
		const superCookie = await ensureSuper();
		const mkRole = async (name: string, perms: string[]) => {
			const res = await call("POST", "/roles", superCookie, {
				name,
				permissions: perms,
			});
			expect(res.status).toBe(201);
			return ((await data(res)) as { id: string }).id;
		};
		const mkUser = async (email: string, roleId: string) => {
			const res = await call("POST", "/users", superCookie, {
				name: "U",
				email,
				password: "password123",
				roleId,
			});
			expect(res.status).toBe(201);
			return ((await data(res)) as { id: string }).id;
		};

		const highRoleId = await mkRole("high-role", [
			"role.manage",
			"user.create",
			"user.update",
			"user.delete",
		]);
		const mgrRoleId = await mkRole("user-mgr", [
			"user.create",
			"user.update",
			"user.delete",
			"user.read",
			"pos.use",
			"data.read",
		]);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-cashier', 'cashier', '[\"pos.use\",\"data.read\"]', 0)",
			)
			.run();
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-admin', 'admin', ?, 0)",
			)
			.bind(JSON.stringify(builtinRolePermissions.admin))
			.run();
		await mkUser("mgr3@example.com", mgrRoleId);
		const mgrCookie = await signInCookie("mgr3@example.com");

		// POST: role.manage is beyond the actor's permissions
		expect(
			(
				await call("POST", "/users", mgrCookie, {
					name: "Sneaky",
					email: "sneaky3@example.com",
					password: "password123",
					roleId: highRoleId,
				})
			).status,
		).toBe(403);

		// PUT: promoting an existing user to the built-in admin role is beyond the actor too
		const staffId = await mkUser("staff3@example.com", "role-cashier");
		expect(
			(
				await call("PUT", `/users/${staffId}`, mgrCookie, {
					roleId: "role-admin",
				})
			).status,
		).toBe(403);

		// subset assignment still works
		expect(
			(
				await call("POST", "/users", mgrCookie, {
					name: "Staff",
					email: "staff4@example.com",
					password: "password123",
					roleId: "role-cashier",
				})
			).status,
		).toBe(201);

		// PUT /roles: a role.manage holder cannot widen a role past own permissions
		const limitedRoleId = await mkRole("limited", ["role.manage", "user.read"]);
		await mkUser("limited@example.com", limitedRoleId);
		const limitedCookie = await signInCookie("limited@example.com");
		expect(
			(
				await call("PUT", `/roles/${limitedRoleId}`, limitedCookie, {
					permissions: ["role.manage", "settings.manage"],
				})
			).status,
		).toBe(403);
		expect(
			(
				await call("PUT", `/roles/${limitedRoleId}`, limitedCookie, {
					permissions: ["role.manage"],
				})
			).status,
		).toBe(200);
	});

	// PNTC: AUTH-N34
	it("AUTH-N34 non-super user create/update/delete cannot edit a super admin profile", async () => {
		const superCookie = await ensureSuper();
		await seedUser("rbac-admin2", "admin", { name: "m", roleId: "role-admin" });
		const adminCookie = await signInCookie("rbac-admin2@example.com");

		expect(
			(
				await call("PUT", "/users/rbac-super", adminCookie, {
					name: "Hacked",
					email: "hacked@example.com",
				})
			).status,
		).toBe(403);
		const row = await db()
			.prepare("SELECT name, email FROM user WHERE id = 'rbac-super'")
			.first<{ name: string; email: string }>();
		expect(row).toMatchObject({ name: "m", email: "rbac-super@example.com" });

		// a super admin may still edit a super admin profile
		expect(
			(
				await call("PUT", "/users/rbac-super", superCookie, {
					name: "Renamed",
				})
			).status,
		).toBe(200);
	});

	// PNTC: AUTH-N32
	it("AUTH-N32 roles API requires role.manage; cashier gets 403", async () => {
		await seedUser("rbac-cashier", "cashier", {
			name: "m",
			roleId: "role-cashier",
		});
		const cashierCookie = await signInCookie("rbac-cashier@example.com");
		expect((await call("GET", "/roles", cashierCookie)).status).toBe(403);
		expect(
			(await call("GET", "/roles/permissions", cashierCookie)).status,
		).toBe(403);
		expect(
			(
				await call("POST", "/roles", cashierCookie, {
					name: "x",
					permissions: [],
				})
			).status,
		).toBe(403);
	});

	// PNTC: AUTH-N87
	it("AUTH-N87 role create/update store the implied read; old keys are rejected", async () => {
		const superCookie = await ensureSuper();
		const created = await call("POST", "/roles", superCookie, {
			name: "hapus-saja",
			permissions: ["product.delete", "product.delete"],
		});
		expect(created.status).toBe(201);
		const { id, permissions: stored } = (await data(created)) as {
			id: string;
			permissions: string[];
		};
		expect(stored).toEqual(["product.read", "product.delete"]);
		const updated = await call("PUT", `/roles/${id}`, superCookie, {
			permissions: ["user.create"],
		});
		expect(
			((await data(updated)) as { permissions: string[] }).permissions,
		).toEqual(["user.read", "user.create"]);
		const row = await db()
			.prepare("SELECT permissions FROM roles WHERE id = ?")
			.bind(id)
			.first<{ permissions: string }>();
		expect(JSON.parse(row?.permissions ?? "[]")).toEqual([
			"user.read",
			"user.create",
		]);
		expect(
			(
				await call("POST", "/roles", superCookie, {
					name: "lama",
					permissions: ["product.write"],
				})
			).status,
		).toBe(400);
	});
});
