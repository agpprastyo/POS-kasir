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
