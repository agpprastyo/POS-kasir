/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const API = `${BASE}/api/v1`;

type Json = {
	success?: boolean;
	details?: { code?: string };
	data?: unknown;
	session?: Record<string, unknown>;
	user?: Record<string, unknown>;
};

const call = async (
	path: string,
	cookie: string,
	init: {
		method?: string;
		headers?: Record<string, string>;
		body?: unknown;
	} = {},
) => {
	const res = await SELF.fetch(`${API}${path}`, {
		method: init.method ?? "GET",
		headers: {
			Cookie: cookie,
			...(init.body ? { "Content-Type": "application/json" } : {}),
			...init.headers,
		},
		body: init.body ? JSON.stringify(init.body) : undefined,
	});
	return { res, json: (await res.json()) as Json };
};
const names = async (cookie: string, headers: Record<string, string> = {}) =>
	(
		(await call("/categories", cookie, { headers })).json.data as {
			name: string;
		}[]
	).map((c) => c.name);

const run = (sql: string, ...b: unknown[]) =>
	db()
		.prepare(sql)
		.bind(...b)
		.run();

describe("workspace session scoping (#540)", () => {
	let both = "";
	let onlyB = "";
	let onlyDefault = "";
	let nobody = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await run(
			"INSERT INTO workspaces (id, name, slug) VALUES ('ws-b', 'Branch B', 'b')",
		);
		await run(
			"INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES ('role-b-cashier', 'ws-b', 'b-cashier', '[\"pos.use\",\"data.read\"]', 0)",
		);
		await run(
			"INSERT INTO categories (workspace_id, name) VALUES ('default', 'cat-default')",
		);
		await run(
			"INSERT INTO categories (workspace_id, name) VALUES ('ws-b', 'cat-b')",
		);

		await seedUser("ws-both", "cashier");
		await seedUser("ws-onlyb", "cashier");
		await seedUser("ws-onlydef", "cashier");
		await seedUser("ws-nobody", "cashier");
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-b', 'ws-both', 'role-b-cashier'), ('ws-b', 'ws-onlyb', 'role-b-cashier')",
		);
		await run(
			"DELETE FROM workspace_members WHERE workspace_id = 'default' AND user_id IN ('ws-onlyb', 'ws-nobody')",
		);

		both = await signInCookie("ws-both@example.com");
		onlyB = await signInCookie("ws-onlyb@example.com");
		onlyDefault = await signInCookie("ws-onlydef@example.com");
		nobody = await signInCookie("ws-nobody@example.com");
	});

	// PNTC: AUTH-P47
	it("AUTH-P47 lists member workspaces with the role name in each", async () => {
		const { json } = await call("/workspaces", both);
		expect(json.data).toEqual([
			{ id: "ws-b", name: "Branch B", slug: "b", role: "b-cashier" },
			{ id: "default", name: "Default", slug: "default", role: "cashier" },
		]);
		const single = await call("/workspaces", onlyDefault);
		expect(single.json.data).toEqual([
			{ id: "default", name: "Default", slug: "default", role: "cashier" },
		]);
		expect((await call("/workspaces", nobody)).json.data).toEqual([]);
	});

	// PNTC: AUTH-P40
	it("AUTH-P40 single membership is active automatically; legacy requests without header work", async () => {
		expect(await names(onlyDefault)).toEqual(["cat-default"]);
		expect(await names(onlyB)).toEqual(["cat-b"]);
	});

	// PNTC: AUTH-N80
	it("AUTH-N80 several memberships and no choice: 403 WORKSPACE_REQUIRED", async () => {
		const { res, json } = await call("/categories", both);
		expect(res.status).toBe(403);
		expect(json.details?.code).toBe("WORKSPACE_REQUIRED");
	});

	// PNTC: AUTH-N85
	it("AUTH-N85 no membership at all: 403 NO_WORKSPACE", async () => {
		const { res, json } = await call("/categories", nobody);
		expect(res.status).toBe(403);
		expect(json.details?.code).toBe("NO_WORKSPACE");
	});

	// PNTC: AUTH-P41
	it("AUTH-P41 switch stores the choice on the session; the header wins over it", async () => {
		const sw = await call("/workspaces/switch", both, {
			method: "POST",
			body: { workspaceId: "ws-b" },
		});
		expect(sw.res.status).toBe(200);
		expect(await names(both)).toEqual(["cat-b"]);
		expect(await names(both, { "X-Workspace-Id": "default" })).toEqual([
			"cat-default",
		]);
		expect(await names(both, { "X-Workspace-Id": "ws-b" })).toEqual(["cat-b"]);
		// the header does not rewrite the session
		expect(await names(both)).toEqual(["cat-b"]);
	});

	// PNTC: AUTH-N81
	it("AUTH-N81 switch or header to a workspace the user is not in: 403 WORKSPACE_NOT_MEMBER", async () => {
		const sw = await call("/workspaces/switch", onlyDefault, {
			method: "POST",
			body: { workspaceId: "ws-b" },
		});
		expect(sw.res.status).toBe(403);
		expect(sw.json.details?.code).toBe("WORKSPACE_NOT_MEMBER");
		const unknown = await call("/workspaces/switch", onlyDefault, {
			method: "POST",
			body: { workspaceId: "nope" },
		});
		expect(unknown.json.details?.code).toBe("WORKSPACE_NOT_MEMBER");

		const h = await call("/categories", onlyDefault, {
			headers: { "X-Workspace-Id": "ws-b" },
		});
		expect(h.res.status).toBe(403);
		expect(h.json.details?.code).toBe("WORKSPACE_NOT_MEMBER");
		// a bad header never falls back to the session or the only membership
		expect(
			(
				await call("/categories", onlyDefault, {
					headers: { "X-Workspace-Id": "nope" },
				})
			).res.status,
		).toBe(403);
		expect(
			(
				await call("/workspaces/switch", onlyDefault, {
					method: "POST",
					body: {},
				})
			).res.status,
		).toBe(400);
	});

	// PNTC: AUTH-P42
	it("AUTH-P42 permissions come from the role in the active workspace", async () => {
		// default role is cashier (no user.read); make ws-b role a user viewer
		await run(
			"UPDATE roles SET permissions = '[\"user.read\"]' WHERE id = 'role-b-cashier'",
		);
		const inB = await call("/users", both, {
			headers: { "X-Workspace-Id": "ws-b" },
		});
		expect(inB.res.status).toBe(200);
		const inDefault = await call("/users", both, {
			headers: { "X-Workspace-Id": "default" },
		});
		expect(inDefault.res.status).toBe(403);
		await run(
			"UPDATE roles SET permissions = '[\"pos.use\",\"data.read\"]' WHERE id = 'role-b-cashier'",
		);
	});

	// PNTC: AUTH-P48
	it("AUTH-P48 activity_logs rows land in the active workspace; sign-in is logged in the user's only workspace", async () => {
		await run(
			'UPDATE roles SET permissions = \'["pos.use", "data.read", "category.create", "category.update", "category.delete"]\' WHERE id = \'role-b-cashier\'',
		);
		const made = await call("/categories", both, {
			method: "POST",
			headers: { "X-Workspace-Id": "ws-b" },
			body: { name: "made-in-b" },
		});
		expect(made.res.status).toBe(201);
		const wsOf = async (where: string) =>
			(
				await db()
					.prepare(`SELECT workspace_id FROM activity_logs WHERE ${where}`)
					.first<{ workspace_id: string }>()
			)?.workspace_id;
		await vi.waitFor(async () => {
			expect(
				await wsOf("entity_type = 'CATEGORY' AND action_type = 'CREATE'"),
			).toBe("ws-b");
		});
		await vi.waitFor(async () => {
			expect(
				await wsOf("action_type = 'LOGIN_SUCCESS' AND entity_id = 'ws-onlyb'"),
			).toBe("ws-b");
		});
		await vi.waitFor(async () => {
			expect(
				await wsOf(
					"action_type = 'LOGIN_SUCCESS' AND entity_id = 'ws-onlydef'",
				),
			).toBe("default");
		});
	});

	// PNTC: AUTH-P38
	it("AUTH-P38 get-session keeps the old shape and adds a resolved session.activeWorkspaceId", async () => {
		const get = async (cookie: string) =>
			(await (
				await SELF.fetch(`${BASE}/api/auth/get-session`, {
					headers: { Cookie: cookie },
				})
			).json()) as Json;
		const one = await get(onlyDefault);
		expect(one.session?.activeWorkspaceId).toBe("default");
		for (const k of [
			"id",
			"token",
			"userId",
			"expiresAt",
			"createdAt",
			"updatedAt",
		])
			expect(one.session, k).toHaveProperty(k);
		for (const k of ["id", "email", "name", "role", "roleId", "isActive"])
			expect(one.user, k).toHaveProperty(k);
		expect(one.user).not.toHaveProperty("activeWorkspaceId");

		// several memberships: null until switched (storage is rolled back between tests)
		expect((await get(both)).session?.activeWorkspaceId).toBeNull();
		await call("/workspaces/switch", both, {
			method: "POST",
			body: { workspaceId: "ws-b" },
		});
		expect((await get(both)).session?.activeWorkspaceId).toBe("ws-b");
		expect((await get(nobody)).session?.activeWorkspaceId).toBeNull();
		const anon = await SELF.fetch(`${BASE}/api/auth/get-session`);
		expect(await anon.json()).toBeNull();
	});
});
