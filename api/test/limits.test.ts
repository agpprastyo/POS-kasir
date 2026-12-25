/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp, type WorkspaceFeatures } from "../src/embed";
import { seedProduct, seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
// logActivity runs through waitUntil: keep the promises so storage is idle when a test ends.
const pending: Promise<unknown>[] = [];
const ctx = {
	waitUntil: (p: Promise<unknown>) => void pending.push(p),
	passThroughOnException() {},
} as unknown as ExecutionContext;

// Mutable per-workspace limits: each request re-resolves, so a change is live on the next one.
const limits: Record<string, WorkspaceFeatures["limits"]> = {};
const limited = createApp({
	workspaceFeatures: (ws) => ({ limits: limits[ws] }),
});
const plain = createApp();

type Body = {
	data?: { id?: string };
	details?: { code?: string; limit?: string };
};
const call = async (
	app: ReturnType<typeof createApp>,
	method: string,
	path: string,
	cookie: string,
	body?: unknown,
	ws?: string,
) => {
	const res = await app.request(
		`/api/v1${path}`,
		{
			method,
			headers: {
				Cookie: cookie,
				...(body ? { "Content-Type": "application/json" } : {}),
				...(ws ? { "X-Workspace-Id": ws } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		},
		env,
		ctx,
	);
	const json = (await res.json().catch(() => ({}))) as Body;
	await Promise.allSettled(pending.splice(0));
	return { res, json };
};
const n = async (sql: string, ...b: unknown[]) =>
	(
		await db()
			.prepare(sql)
			.bind(...b)
			.first<{ n: number }>()
	)?.n ?? 0;
const activeProducts = (ws: string) =>
	n(
		"SELECT COUNT(*) AS n FROM products WHERE workspace_id = ? AND deleted_at IS NULL",
		ws,
	);
const activeUsers = (ws: string) =>
	n(
		"SELECT COUNT(*) AS n FROM workspace_members m JOIN user u ON u.id = m.user_id WHERE m.workspace_id = ? AND u.is_active = 1",
		ws,
	);

let seq = 0;
const seedInactiveUser = async () => {
	const id = `lim-i-${++seq}`;
	await seedUser(id, "cashier");
	await db()
		.prepare("UPDATE user SET is_active = 0 WHERE id = ?")
		.bind(id)
		.run();
	return id;
};
const newProduct = (name = `P${++seq}`) => ({ name, price: 1000 });
const newUser = (ws?: string) => ({
	name: "U",
	email: `lim${++seq}@example.com`,
	password: "secret123",
	...(ws ? { roleId: "role-b-cashier" } : { role: "cashier" }),
});

describe("per-workspace limits (#627)", () => {
	let admin = "";
	let adminB = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT INTO workspaces (id, name, slug) VALUES ('ws-b', 'B', 'b')",
			)
			.run();
		await db()
			.prepare(
				`INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES
				('role-b-admin', 'ws-b', 'b-admin', '["product.create", "product.update","product.delete","user.read","user.create", "user.update", "user.delete"]', 0),
				('role-b-cashier', 'ws-b', 'b-cashier', '[]', 0)`,
			)
			.run();
		await seedUser("lim-admin", "admin");
		await seedUser("lim-adminb", "cashier");
		await db()
			.prepare("DELETE FROM workspace_members WHERE user_id = 'lim-adminb'")
			.run();
		await db()
			.prepare(
				"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-b', 'lim-adminb', 'role-b-admin')",
			)
			.run();
		admin = await signInCookie("lim-admin@example.com");
		adminB = await signInCookie("lim-adminb@example.com");
	});

	// PNTC: LIM-P01
	it("LIM-P01 creates are unlimited without a resolver and without a limit", async () => {
		limits.default = undefined;
		for (const app of [plain, limited]) {
			expect(
				(await call(app, "POST", "/products", admin, newProduct())).res.status,
			).toBe(201);
			expect(
				(await call(app, "POST", "/users", admin, newUser())).res.status,
			).toBe(201);
		}
	});

	// PNTC: LIM-N01
	it("LIM-N01 POST /products at the limit is 403 limit_reached; limit N allows N and denies N+1", async () => {
		const room = 2;
		limits.default = { products: (await activeProducts("default")) + room };
		for (let i = 0; i < room; i++)
			expect(
				(await call(limited, "POST", "/products", admin, newProduct())).res
					.status,
			).toBe(201);
		const before = await activeProducts("default");
		const denied = await call(
			limited,
			"POST",
			"/products",
			admin,
			newProduct(),
		);
		expect(denied.res.status).toBe(403);
		expect(denied.json.details).toEqual({
			code: "limit_reached",
			limit: "products",
		});
		expect(await activeProducts("default")).toBe(before);
	});

	// PNTC: LIM-N02
	it("LIM-N02 limit 0 denies every product create", async () => {
		limits.default = { products: 0 };
		const r = await call(limited, "POST", "/products", admin, newProduct());
		expect(r.res.status).toBe(403);
		expect(r.json.details?.code).toBe("limit_reached");
	});

	// PNTC: LIM-P02
	it("LIM-P02 update and delete stay allowed at the limit; deleted products do not count; limit change is live next request", async () => {
		const id = `lim-p-${++seq}`;
		await seedProduct(id);
		limits.default = { products: await activeProducts("default") };
		expect(
			(await call(limited, "POST", "/products", admin, newProduct())).res
				.status,
		).toBe(403);
		expect(
			(await call(limited, "PATCH", `/products/${id}`, admin, { price: 2000 }))
				.res.status,
		).toBe(200);
		expect(
			(await call(limited, "DELETE", `/products/${id}`, admin)).res.status,
		).toBe(200);
		// the trashed product freed one slot
		expect(
			(await call(limited, "POST", "/products", admin, newProduct())).res
				.status,
		).toBe(201);
		expect(
			(await call(limited, "POST", "/products", admin, newProduct())).res
				.status,
		).toBe(403);
		limits.default = { products: (await activeProducts("default")) + 1 };
		expect(
			(await call(limited, "POST", "/products", admin, newProduct())).res
				.status,
		).toBe(201);
		expect(
			(await call(limited, "POST", "/products", admin, newProduct())).res
				.status,
		).toBe(403);
	});

	// PNTC: LIM-N03
	it("LIM-N03 POST /users at the limit is 403 limit_reached and creates no user", async () => {
		const room = 2;
		limits.default = { users: (await activeUsers("default")) + room };
		for (let i = 0; i < room; i++)
			expect(
				(await call(limited, "POST", "/users", admin, newUser())).res.status,
			).toBe(201);
		const users = await n("SELECT COUNT(*) AS n FROM user");
		const accounts = await n("SELECT COUNT(*) AS n FROM account");
		const denied = await call(limited, "POST", "/users", admin, newUser());
		expect(denied.res.status).toBe(403);
		expect(denied.json.details).toEqual({
			code: "limit_reached",
			limit: "users",
		});
		expect(await n("SELECT COUNT(*) AS n FROM user")).toBe(users);
		expect(await n("SELECT COUNT(*) AS n FROM account")).toBe(accounts);
	});

	// PNTC: LIM-N04
	it("LIM-N04 limit 0 denies every user create", async () => {
		limits.default = { users: 0 };
		const r = await call(limited, "POST", "/users", admin, newUser());
		expect(r.res.status).toBe(403);
		expect(r.json.details?.code).toBe("limit_reached");
	});

	// PNTC: LIM-P03
	it("LIM-P03 deactivated users do not count; limit change is live next request; update stays allowed", async () => {
		limits.default = { users: await activeUsers("default") };
		expect(
			(await call(limited, "POST", "/users", admin, newUser())).res.status,
		).toBe(403);
		const victim = `lim-v-${++seq}`;
		await seedUser(victim, "cashier");
		limits.default = { users: await activeUsers("default") };
		expect(
			(
				await call(limited, "PUT", `/users/${victim}`, admin, {
					name: "Renamed",
				})
			).res.status,
		).toBe(200);
		expect(
			(await call(limited, "DELETE", `/users/${victim}`, admin)).res.status,
		).toBe(200);
		expect(
			(await call(limited, "POST", "/users", admin, newUser())).res.status,
		).toBe(201);
		expect(
			(await call(limited, "POST", "/users", admin, newUser())).res.status,
		).toBe(403);
		limits.default = { users: (await activeUsers("default")) + 1 };
		expect(
			(await call(limited, "POST", "/users", admin, newUser())).res.status,
		).toBe(201);
	});

	// PNTC: LIM-P04
	it("LIM-P04 limits are per workspace: member add and product create in another workspace", async () => {
		limits.default = { products: 0, users: 0 };
		limits["ws-b"] = {
			products: (await activeProducts("ws-b")) + 1,
			users: (await activeUsers("ws-b")) + 1,
		};
		const b = (m: string, p: string, body?: unknown) =>
			call(limited, m, p, adminB, body, "ws-b");
		expect((await b("POST", "/products", newProduct())).res.status).toBe(201);
		expect((await b("POST", "/products", newProduct())).res.status).toBe(403);
		expect((await b("POST", "/users", newUser("ws-b"))).res.status).toBe(201);
		const denied = await b("POST", "/users", newUser("ws-b"));
		expect(denied.res.status).toBe(403);
		expect(denied.json.details?.code).toBe("limit_reached");
		expect(
			await n(
				"SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = 'ws-b'",
			),
		).toBe(await activeUsers("ws-b"));
	});

	// PNTC: LIM-N05
	it("LIM-N05 concurrent creates cannot both pass the limit", async () => {
		limits.default = {
			products: (await activeProducts("default")) + 1,
			users: (await activeUsers("default")) + 1,
		};
		const statuses = async (path: string, make: () => unknown) =>
			(
				await Promise.all(
					[0, 1, 2].map(() => call(limited, "POST", path, admin, make())),
				)
			)
				.map((r) => r.res.status)
				.sort();
		expect(await statuses("/products", newProduct)).toEqual([201, 403, 403]);
		expect(await statuses("/users", newUser)).toEqual([201, 403, 403]);
	});

	// PNTC: LIM-N07
	it("LIM-N07 odd limit values through the create routes: negative and fractional deny, Infinity and NaN do not", async () => {
		const create = async (
			path: string,
			make: () => unknown,
			key: "products" | "users",
			value: number,
		) => {
			limits.default = { [key]: value };
			return (await call(limited, "POST", path, admin, make())).res.status;
		};
		const cases = [
			["/products", () => newProduct(), "products", activeProducts],
			["/users", () => newUser(), "users", activeUsers],
		] as const;
		for (const [path, make, key, active] of cases) {
			expect(await create(path, make, key, -1)).toBe(403);
			// fractional: count < limit, so room for exactly one more
			const count = await active("default");
			expect(await create(path, make, key, count + 0.5)).toBe(201);
			expect(await create(path, make, key, count + 0.5)).toBe(403);
			expect(await create(path, make, key, Number.POSITIVE_INFINITY)).toBe(201);
			expect(await create(path, make, key, Number.NaN)).toBe(201);
		}
	});

	// PNTC: LIM-P05
	it("LIM-P05 restore and reactivate below the limit pass; no limit passes; unknown ids stay 404", async () => {
		const pid = `lim-rp-${++seq}`;
		await seedProduct(pid, { deleted: true });
		limits.default = { products: (await activeProducts("default")) + 1 };
		expect(
			(await call(limited, "POST", `/products/trash/${pid}/restore`, admin)).res
				.status,
		).toBe(200);
		expect(
			(await call(limited, "POST", "/products/trash/nope/restore", admin)).res
				.status,
		).toBe(404);

		const uid = await seedInactiveUser();
		limits.default = { users: (await activeUsers("default")) + 1 };
		expect(
			(await call(limited, "POST", `/users/${uid}/toggle-status`, admin)).res
				.status,
		).toBe(200);
		limits.default = { users: 0 };
		expect(
			(await call(limited, "POST", "/users/nope/toggle-status", admin)).res
				.status,
		).toBe(404);
	});

	// PNTC: LIM-N08
	it("LIM-N08 restoring a product at the limit is 403 limit_reached and stays trashed; limit 0 denies", async () => {
		const pid = `lim-rn-${++seq}`;
		await seedProduct(pid, { deleted: true });
		for (const max of [await activeProducts("default"), 0]) {
			limits.default = { products: max };
			const r = await call(
				limited,
				"POST",
				`/products/trash/${pid}/restore`,
				admin,
			);
			expect(r.res.status).toBe(403);
			expect(r.json.details).toEqual({
				code: "limit_reached",
				limit: "products",
			});
			expect(
				await n(
					"SELECT COUNT(*) AS n FROM products WHERE id = ? AND deleted_at IS NOT NULL",
					pid,
				),
			).toBe(1);
		}
		limits.default = undefined;
		expect(
			(await call(limited, "POST", `/products/trash/${pid}/restore`, admin)).res
				.status,
		).toBe(200);
	});

	// PNTC: LIM-N09
	it("LIM-N09 reactivating a user at the limit is 403 limit_reached and stays inactive; deactivating stays allowed; limit 0 denies", async () => {
		const uid = await seedInactiveUser();
		for (const max of [await activeUsers("default"), 0]) {
			limits.default = { users: max };
			const r = await call(
				limited,
				"POST",
				`/users/${uid}/toggle-status`,
				admin,
			);
			expect(r.res.status).toBe(403);
			expect(r.json.details).toEqual({ code: "limit_reached", limit: "users" });
			expect(await n("SELECT is_active AS n FROM user WHERE id = ?", uid)).toBe(
				0,
			);
		}
		const active = `lim-ta-${++seq}`;
		await seedUser(active, "cashier");
		limits.default = { users: 0 };
		expect(
			(await call(limited, "POST", `/users/${active}/toggle-status`, admin)).res
				.status,
		).toBe(200);
		limits.default = undefined;
		expect(
			(await call(limited, "POST", `/users/${uid}/toggle-status`, admin)).res
				.status,
		).toBe(200);
	});

	// PNTC: LIM-N10
	it("LIM-N10 concurrent restores and reactivations cannot both pass the limit", async () => {
		const pids = [0, 1, 2].map(() => `lim-cr-${++seq}`);
		for (const pid of pids) await seedProduct(pid, { deleted: true });
		const uids = [await seedInactiveUser(), await seedInactiveUser()];
		uids.push(await seedInactiveUser());
		limits.default = {
			products: (await activeProducts("default")) + 1,
			users: (await activeUsers("default")) + 1,
		};
		const statuses = async (paths: string[]) =>
			(
				await Promise.all(
					paths.map((path) => call(limited, "POST", path, admin)),
				)
			)
				.map((r) => r.res.status)
				.sort();
		expect(
			await statuses(pids.map((id) => `/products/trash/${id}/restore`)),
		).toEqual([200, 403, 403]);
		expect(
			await statuses(uids.map((id) => `/users/${id}/toggle-status`)),
		).toEqual([200, 403, 403]);
	});

	// PNTC: LIM-N11
	it("LIM-N11 parallel reactivations of the same user: one wins, the others are idempotent 200, limit holds", async () => {
		const uid = await seedInactiveUser();
		const max = (await activeUsers("default")) + 1;
		limits.default = { users: max };
		const rs = await Promise.all(
			[0, 1, 2].map(() =>
				call(limited, "POST", `/users/${uid}/toggle-status`, admin),
			),
		);
		expect(rs.map((r) => r.res.status)).toEqual([200, 200, 200]);
		expect(rs.some((r) => r.json.details?.code === "limit_reached")).toBe(
			false,
		);
		expect(await activeUsers("default")).toBe(max);
	});

	// PNTC: LIM-N12
	it("LIM-N12 restoring an unknown or an active product at a full limit is 404, not limit_reached", async () => {
		const pid = `lim-ra-${++seq}`;
		await seedProduct(pid);
		limits.default = { products: await activeProducts("default") };
		for (const id of ["nope", pid]) {
			const r = await call(
				limited,
				"POST",
				`/products/trash/${id}/restore`,
				admin,
			);
			expect([id, r.res.status, r.json.details?.code]).toEqual([
				id,
				404,
				undefined,
			]);
		}
	});

	// PNTC: LIM-N13
	it("LIM-N13 reactivating a member of another workspace is 409 with a resolver; without one it is 200", async () => {
		const uid = await seedInactiveUser();
		await db()
			.prepare(
				"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-b', ?, 'role-b-cashier')",
			)
			.bind(uid)
			.run();
		limits.default = { users: (await activeUsers("default")) + 5 };
		const r = await call(limited, "POST", `/users/${uid}/toggle-status`, admin);
		expect(r.res.status).toBe(409);
		expect(r.json.details?.code).toBe("member_of_other_workspace");
		expect(await n("SELECT is_active AS n FROM user WHERE id = ?", uid)).toBe(
			0,
		);
		expect(
			(await call(plain, "POST", `/users/${uid}/toggle-status`, admin)).res
				.status,
		).toBe(200);
	});

	// PNTC: LIM-N06
	it("LIM-N06 checkout, shift and order history are never gated", async () => {
		limits.default = { products: 0, users: 0 };
		for (const [method, path] of [
			["GET", "/orders"],
			["GET", "/shifts/current"],
			["POST", "/shifts/start"],
		] as const) {
			const r = await call(
				limited,
				method,
				path,
				admin,
				method === "POST" ? { startingCash: 0 } : undefined,
			);
			expect([path, r.json.details?.code]).toEqual([path, undefined]);
			expect(r.res.status).not.toBe(403);
		}
	});
});
