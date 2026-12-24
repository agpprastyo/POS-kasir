/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { orderSyncName } from "../src/lib/db";
import { miscRoutes } from "../src/routes/misc";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const r2 = () => (env as TestEnv).R2;
const ORIGIN = "http://localhost:8787";
const API = `${ORIGIN}/api/v1`;

const run = (sql: string, ...b: unknown[]) =>
	db()
		.prepare(sql)
		.bind(...b)
		.run();

const upload = (
	path: string,
	field: string,
	cookie: string,
	headers: Record<string, string> = {},
) => {
	const body = new FormData();
	body.set(
		field,
		new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" }),
	);
	return SELF.fetch(`${API}${path}`, {
		method: "POST",
		headers: { Cookie: cookie, Origin: "http://localhost:5173", ...headers },
		body,
	});
};
const urlOf = async (res: Response, k: string) =>
	((await res.json()) as { data: Record<string, string> }).data[k] as string;
// Real R2 reads through SELF break isolated storage (see assets.test.ts): serve through the
// route with a fake bucket that holds exactly the keys really written, plus `extra` ones.
const serve = async (path: string, extra: string[] = []) => {
	const stored = new Set([
		...(await r2().list()).objects.map((o) => o.key),
		...extra,
	]);
	const obj = {
		body: new Uint8Array([1]),
		httpEtag: '"e"',
		writeHttpMetadata: (h: Headers) => h.set("content-type", "image/png"),
	};
	return miscRoutes.request(
		path.replace(ORIGIN, ""),
		{},
		{ R2: { get: async (k: string) => (stored.has(k) ? obj : null) } },
	);
};
const keys = async (prefix: string) =>
	(await r2().list({ prefix })).objects.map((o) => o.key);

describe("workspace asset and room scoping (#530)", () => {
	let adminB = "";
	let defMgr = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await run(
			"INSERT INTO workspaces (id, name, slug) VALUES ('ws-img', 'Branch img', 'img')",
		);
		await run(
			`INSERT INTO roles (id, workspace_id, name, permissions, is_system)
			 VALUES ('role-img-admin', 'ws-img', 'img-admin', '["product.create", "product.update","settings.manage"]', 0)`,
		);
		await seedUser("wa-adminb", "cashier");
		await seedUser("wa-def", "manager");
		await run("DELETE FROM workspace_members WHERE user_id = 'wa-adminb'");
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-img', 'wa-adminb', 'role-img-admin')",
		);
		await run(
			"INSERT INTO products (id, workspace_id, name, price, cost_price, stock) VALUES ('wa-p-def', 'default', 'D', 1, 0, 1), ('wa-p-b', 'ws-img', 'B', 1, 0, 1)",
		);
		adminB = await signInCookie("wa-adminb@example.com");
		defMgr = await signInCookie("wa-def@example.com");
	});

	// PNTC: ASSET-P03
	it("ASSET-P03 default keeps the pre-workspace key and URL; another workspace gets a namespaced key; both URLs are served", async () => {
		const d = await upload("/products/wa-p-def/image", "image", defMgr);
		expect(d.status).toBe(200);
		const dUrl = await urlOf(d, "imageUrl");
		expect(dUrl).toMatch(
			/^\/api\/v1\/assets\/products\/wa-p-def-[0-9a-f-]{36}$/,
		);
		expect(await keys("products/wa-p-def-")).toHaveLength(1);

		const b = await upload("/products/wa-p-b/image", "image", adminB);
		expect(b.status).toBe(200);
		const bUrl = await urlOf(b, "imageUrl");
		expect(bUrl).toMatch(
			/^\/api\/v1\/assets\/workspaces\/ws-img\/products\/wa-p-b-[0-9a-f-]{36}$/,
		);
		expect(await keys("workspaces/ws-img/products/wa-p-b-")).toHaveLength(1);
		expect(await keys("products/wa-p-b-")).toHaveLength(0);

		for (const u of [dUrl, bUrl]) expect((await serve(u)).status).toBe(200);

		// an object stored before workspaces existed is still served
		expect(
			(
				await serve("/api/v1/assets/products/legacy-img", [
					"products/legacy-img",
				])
			).status,
		).toBe(200);

		const logo = await upload("/settings/branding/logo", "logo", adminB, {
			"X-Workspace-Id": "ws-img",
		});
		expect(await urlOf(logo, "logoUrl")).toMatch(
			/^\/api\/v1\/assets\/workspaces\/ws-img\/branding\/logo-/,
		);
	});

	// PNTC: ASSET-N05
	it("ASSET-N05 an image of workspace B is not reachable under the default key space, and B cannot upload to a default product", async () => {
		// R2 is rolled back between tests: upload here
		expect(
			(await upload("/products/wa-p-b/image", "image", adminB)).status,
		).toBe(200);
		const [stored] = await keys("workspaces/ws-img/products/wa-p-b-");
		expect(stored).toBeDefined();
		const bare = (stored as string).replace(/^workspaces\/ws-img\//, "");
		for (const base of ["/api/v1/assets/", "/assets/"])
			expect((await serve(`${base}${bare}`)).status).toBe(404);

		const before = (await r2().list()).objects.length;
		const cross = await upload("/products/wa-p-def/image", "image", adminB);
		expect(cross.status).toBe(404);
		expect((await r2().list()).objects.length).toBe(before);
	});

	// PNTC: ASSET-N06
	it("ASSET-N06 the namespace is not a public prefix: workspaces/<id>/ needs an allowlisted prefix and `default` has no alias", async () => {
		const bad = [
			"workspaces/ws-img/backups/daily/x",
			"workspaces/ws-img/exports/x",
			"workspaces/default/products/alias",
			"workspaces/ws-img/../backups/x",
		];
		for (const k of bad)
			for (const base of ["/api/v1/assets/", "/assets/"])
				expect((await serve(`${base}${k}`, bad)).status).toBe(404);
	});

	// PNTC: WS-P04
	it("WS-P04 a request without X-Workspace-Id lands in the legacy `default-store` room and not in another workspace's room", async () => {
		const res = await SELF.fetch(`${API}/ws`, {
			headers: { Upgrade: "websocket", Cookie: defMgr },
		});
		expect(res.status).toBe(101);
		const sock = res.webSocket as WebSocket;
		sock.accept();
		const ns = (env as unknown as Env).ORDER_SYNC_DO;
		const event = {
			type: "order:created" as const,
			orderId: "wa-evt",
			timestamp: "2026-01-01T00:00:00.000Z",
		};
		expect(orderSyncName("default")).toBe("default-store");
		expect(await ns.getByName("default-store").broadcastOrderEvent(event)).toBe(
			1,
		);
		expect(
			await ns.getByName(orderSyncName("ws-img")).broadcastOrderEvent(event),
		).toBe(0);
		sock.close();
	});

	// PNTC: WS-N03
	it("WS-N03 every Durable Object lookup in api/src goes through orderSyncName", () => {
		const srcs = import.meta.glob<string>("../src/**/*.ts", {
			query: "?raw",
			import: "default",
			eager: true,
		});
		const hits = Object.entries(srcs).flatMap(([f, src]) =>
			[...src.matchAll(/ORDER_SYNC_DO\s*\.\s*(\w+)\(([^)]*)\)?/g)].map((m) => ({
				f,
				call: m[1],
				arg: m[2],
			})),
		);
		expect(hits.length).toBeGreaterThan(0);
		for (const h of hits) {
			expect(["getByName", "idFromName"], h.f).toContain(h.call);
			expect(h.arg?.replace(/\s/g, ""), h.f).toMatch(/^orderSyncName\(/);
		}
	});
});
