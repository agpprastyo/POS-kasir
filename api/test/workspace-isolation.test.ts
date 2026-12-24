/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { dumpDatabase } from "../src/lib/backup";
import { orderSyncName } from "../src/lib/db";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";
const B = { "X-Workspace-Id": "ws-b" };
const DEF = { "X-Workspace-Id": "default" };

type Json = {
	data?: unknown;
	message?: string;
	details?: { code?: string };
	session?: { activeWorkspaceId?: string | null };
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
	return { res, json: (await res.json().catch(() => ({}))) as Json };
};
const run = (sql: string, ...b: unknown[]) =>
	db()
		.prepare(sql)
		.bind(...b)
		.run();
const members = async (userId: string) =>
	(
		await db()
			.prepare(
				"SELECT workspace_id, role_id FROM workspace_members WHERE user_id = ? ORDER BY workspace_id",
			)
			.bind(userId)
			.all<{ workspace_id: string; role_id: string }>()
	).results;

const ADMIN_B_PERMS =
	'["pos.use","data.read","user.read","user.create", "user.update", "user.delete","role.manage","settings.manage"]';

describe("workspace isolation (#540)", () => {
	let adminB = "";
	let both = "";
	let defOnly = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		for (const [id, slug] of [
			["ws-b", "b"],
			["ws-c", "c"],
		] as const)
			await run(
				"INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)",
				id,
				`Branch ${slug}`,
				slug,
			);
		await run(
			`INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES
			('role-b-admin', 'ws-b', 'b-admin', '${ADMIN_B_PERMS}', 0),
			('role-b-cashier', 'ws-b', 'b-cashier', '["pos.use","data.read"]', 0),
			('role-b-lead', 'ws-b', 'b-lead', '["pos.use","data.read"]', 0),
			('role-b-temp', 'ws-b', 'b-temp', '["pos.use","data.read"]', 0),
			('role-c-cashier', 'ws-c', 'c-cashier', '["pos.use","data.read"]', 0)`,
		);

		await seedUser("wi-adminb", "cashier");
		await seedUser("wi-both", "cashier");
		await seedUser("wi-defonly", "cashier");
		await seedUser("wi-bonly", "cashier");
		await seedUser("wi-temp", "cashier");
		await run(
			"DELETE FROM workspace_members WHERE user_id IN ('wi-adminb', 'wi-bonly', 'wi-temp')",
		);
		await run(
			`INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES
			('ws-b', 'wi-adminb', 'role-b-admin'),
			('ws-b', 'wi-both', 'role-b-cashier'),
			('ws-b', 'wi-bonly', 'role-b-cashier'),
			('ws-b', 'wi-temp', 'role-b-temp')`,
		);
		adminB = await signInCookie("wi-adminb@example.com");
		both = await signInCookie("wi-both@example.com");
		defOnly = await signInCookie("wi-defonly@example.com");
	});

	// PNTC: AUTH-P43
	it("AUTH-P43 /users reads and writes only reach members of the active workspace", async () => {
		const list = await call("/users", adminB);
		const ids = (list.json.data as { id: string }[]).map((u) => u.id).sort();
		expect(ids).toEqual(["wi-adminb", "wi-bonly", "wi-both", "wi-temp"]);
		expect(
			(list.json.data as { id: string; role: string }[]).find(
				(u) => u.id === "wi-both",
			)?.role,
		).toBe("b-cashier");

		expect((await call("/users/wi-bonly", adminB)).res.status).toBe(200);
		// a user who is only in `default` does not exist for the admin of ws-b
		expect((await call("/users/wi-defonly", adminB)).res.status).toBe(404);
		expect(
			(
				await call("/users/wi-defonly", adminB, {
					method: "PUT",
					body: { name: "hijacked", roleId: "role-b-lead" },
				})
			).res.status,
		).toBe(404);
		expect(
			(
				await call("/users/wi-defonly/toggle-status", adminB, {
					method: "POST",
				})
			).res.status,
		).toBe(404);
		expect(
			(await call("/users/wi-defonly", adminB, { method: "DELETE" })).res
				.status,
		).toBe(404);
		const row = await db()
			.prepare(
				"SELECT name, is_active, role_id FROM user WHERE id = 'wi-defonly'",
			)
			.first<{ name: string; is_active: number; role_id: string }>();
		expect(row).toEqual({
			name: "cashier",
			is_active: 1,
			role_id: "role-cashier",
		});
		expect(await members("wi-defonly")).toEqual([
			{ workspace_id: "default", role_id: "role-cashier" },
		]);
	});

	// PNTC: AUTH-P44
	it("AUTH-P44 POST/PUT /users write the membership of the active workspace; a role of another workspace is invalid", async () => {
		const made = await call("/users", adminB, {
			method: "POST",
			body: {
				name: "New B",
				email: "new-b@example.com",
				password: "password123",
				roleId: "role-b-cashier",
			},
		});
		expect(made.res.status).toBe(201);
		const id = (made.json.data as { id: string }).id;
		expect(await members(id)).toEqual([
			{ workspace_id: "ws-b", role_id: "role-b-cashier" },
		]);
		expect((await signInCookie("new-b@example.com")).length).toBeGreaterThan(0);

		const foreign = await call("/users", adminB, {
			method: "POST",
			body: {
				name: "Nope",
				email: "nope@example.com",
				password: "password123",
				roleId: "role-cashier",
			},
		});
		expect(foreign.res.status).toBe(400);
		expect(
			(
				await call(`/users/${id}`, adminB, {
					method: "PUT",
					body: { roleId: "role-c-cashier" },
				})
			).res.status,
		).toBe(400);

		const upd = await call(`/users/${id}`, adminB, {
			method: "PUT",
			body: { roleId: "role-b-lead" },
		});
		expect(upd.res.status).toBe(200);
		expect((upd.json.data as { roleId: string }).roleId).toBe("role-b-lead");
		expect(await members(id)).toEqual([
			{ workspace_id: "ws-b", role_id: "role-b-lead" },
		]);
		expect(
			((await call(`/users/${id}`, adminB)).json.data as { role: string }).role,
		).toBe("b-lead");
	});

	// PNTC: AUTH-N82
	it("AUTH-N82 DELETE /roles/:id is refused while a membership uses the role", async () => {
		const res = await call("/roles/role-b-temp", adminB, { method: "DELETE" });
		expect(res.res.status).toBe(409);
		await run("DELETE FROM workspace_members WHERE user_id = 'wi-temp'");
		expect(
			(await call("/roles/role-b-temp", adminB, { method: "DELETE" })).res
				.status,
		).toBe(200);
	});

	// PNTC: AUTH-N83
	it("AUTH-N83 a stale session choice counts as unset (get-session and requests agree)", async () => {
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-c', 'wi-both', 'role-c-cashier')",
		);
		expect(
			(
				await call("/workspaces/switch", both, {
					method: "POST",
					body: { workspaceId: "ws-b" },
				})
			).res.status,
		).toBe(200);
		const session = async () =>
			(
				(await (
					await SELF.fetch("http://localhost:8787/api/auth/get-session", {
						headers: { Cookie: both },
					})
				).json()) as Json
			).session?.activeWorkspaceId;
		expect(await session()).toBe("ws-b");

		await run(
			"DELETE FROM workspace_members WHERE user_id = 'wi-both' AND workspace_id = 'ws-b'",
		);
		// two memberships left, the stored choice is gone: nothing is guessed
		expect(await session()).toBeNull();
		const needs = await call("/categories", both);
		expect(needs.res.status).toBe(403);
		expect(needs.json.details?.code).toBe("WORKSPACE_REQUIRED");

		await run(
			"DELETE FROM workspace_members WHERE user_id = 'wi-both' AND workspace_id = 'ws-c'",
		);
		// one membership left: it is active, the stale 'ws-b' is ignored
		expect(await session()).toBe("default");
		expect((await call("/categories", both)).res.status).toBe(200);
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-b', 'wi-both', 'role-b-cashier')",
		);
	});

	// PNTC: ORD-P23
	it("ORD-P23 Midtrans webhook: owning workspace resolved from the order number; 404 unknown; 409 in several workspaces", async () => {
		const order = (id: string, ws: string, n: string) =>
			run(
				"INSERT INTO orders (id, workspace_id, order_number, status, gross_total, net_total) VALUES (?, ?, ?, 'open', 10000, 10000)",
				id,
				ws,
				n,
			);
		await order("wi-o-def", "default", "ORD-WI-DEF");
		await order("wi-o-b", "ws-b", "ORD-WI-B");
		await order("wi-o-dup-d", "default", "ORD-WI-DUP");
		await order("wi-o-dup-b", "ws-b", "ORD-WI-DUP");

		const notify = async (orderId: string) => {
			const sig = [
				...new Uint8Array(
					await crypto.subtle.digest(
						"SHA-512",
						new TextEncoder().encode(`${orderId}20010000.00test-midtrans-key`),
					),
				),
			]
				.map((x) => x.toString(16).padStart(2, "0"))
				.join("");
			return SELF.fetch(`${API}/orders/midtrans-notification`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					order_id: orderId,
					status_code: "200",
					gross_amount: "10000.00",
					signature_key: sig,
					transaction_status: "settlement",
				}),
			});
		};
		const status = async (id: string) =>
			(
				await db()
					.prepare("SELECT status FROM orders WHERE id = ?")
					.bind(id)
					.first<{ status: string }>()
			)?.status;

		expect((await notify("ORD-WI-NOPE")).status).toBe(404);
		expect((await notify("ORD-WI-DUP")).status).toBe(409);
		expect(await status("wi-o-dup-d")).toBe("open");
		expect(await status("wi-o-dup-b")).toBe("open");

		expect((await notify("ORD-WI-B")).status).toBe(200);
		expect(await status("wi-o-b")).toBe("paid");
		expect(await status("wi-o-def")).toBe("open");
		expect((await notify("ORD-WI-DEF")).status).toBe(200);
		expect(await status("wi-o-def")).toBe("paid");
	});

	// PNTC: AUTH-P45
	it("AUTH-P45 branding cache (KV) is per workspace", async () => {
		const name = async (cookie: string, h: Record<string, string>) =>
			(
				(await call("/settings/branding", cookie, { headers: h })).json
					.data as { storeName?: string }
			).storeName;
		const before = await name(both, DEF);
		expect(before).not.toBe("Store B");
		const put = await call("/settings/branding", adminB, {
			method: "PUT",
			body: { storeName: "Store B" },
		});
		expect(put.res.status).toBe(200);
		expect(await name(adminB, B)).toBe("Store B");
		// default neither reads nor loses its own cached value
		expect(await name(both, DEF)).toBe(before);
		expect(await name(both, B)).toBe("Store B");
	});

	// PNTC: AUTH-P46
	it("AUTH-P46 order sync Durable Object is one room per workspace", async () => {
		const connect = async (cookie: string, h: Record<string, string> = {}) => {
			const res = await SELF.fetch("http://localhost:8787/api/v1/ws", {
				headers: { Upgrade: "websocket", Cookie: cookie, ...h },
			});
			expect(res.status).toBe(101);
			const ws = res.webSocket as WebSocket;
			ws.accept();
			return ws;
		};
		const wsB = await connect(adminB);
		const wsDef = await connect(defOnly);
		const ns = (env as unknown as Env).ORDER_SYNC_DO;
		const event = {
			type: "order:created" as const,
			orderId: "wi-evt",
			orderNumber: "ORD-WI-EVT",
			status: "open",
			timestamp: "2026-01-01T00:00:00.000Z",
		};
		expect(orderSyncName("default")).toBe("default-store");
		expect(orderSyncName("ws-b")).not.toBe(orderSyncName("default"));
		expect(
			await ns.getByName(orderSyncName("ws-b")).broadcastOrderEvent(event),
		).toBe(1);
		expect(
			await ns.getByName(orderSyncName("default")).broadcastOrderEvent(event),
		).toBe(1);
		wsB.close();
		wsDef.close();
	});

	// PNTC: AUTH-N84
	it("AUTH-N84 the API offers no way to create a workspace (the second one is seeded, creation is a later feature)", async () => {
		for (const method of ["POST", "PUT", "DELETE"]) {
			const res = await call("/workspaces", adminB, {
				method,
				body: { name: "x", slug: "x" },
			});
			expect([404, 405]).toContain(res.res.status);
		}
		expect(
			(await call("/workspaces/switch", adminB, { method: "PUT", body: {} }))
				.res.status,
		).toBe(404);
		const n = await db()
			.prepare("SELECT COUNT(*) AS n FROM workspaces")
			.first<{ n: number }>();
		expect(n?.n).toBe(3);
	});

	// PNTC: BKP-P10
	it("BKP-P10 the dump writes triggers after every INSERT (replay must not fire them)", async () => {
		const lines: string[] = [];
		let buf = "";
		for await (const chunk of dumpDatabase(db())) buf += chunk;
		lines.push(...buf.split("\n"));
		const lastInsert = lines
			.map((l) => l.startsWith("INSERT INTO"))
			.lastIndexOf(true);
		const firstTrigger = lines.findIndex((l) => l.startsWith("CREATE TRIGGER"));
		expect(firstTrigger).toBeGreaterThan(-1);
		expect(firstTrigger).toBeGreaterThan(lastInsert);
		expect(
			lines.filter((l) => l.startsWith("CREATE TRIGGER")).length,
		).toBeGreaterThanOrEqual(3);
	});
});
