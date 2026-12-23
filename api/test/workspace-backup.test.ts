/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import {
	WORKSPACE_RESTORE_MAX_BYTES,
	workspaceBackupFile,
} from "@pos-kasir/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1/workspace-backup";
const run = (sql: string, ...b: unknown[]) =>
	db()
		.prepare(sql)
		.bind(...b)
		.run();
const count = async (table: string, ws: string) =>
	(
		await db()
			.prepare(`SELECT count(*) AS n FROM ${table} WHERE workspace_id = ?`)
			.bind(ws)
			.first<{ n: number }>()
	)?.n;

let seq = 0;
const exportOf = (cookie: string, headers: Record<string, string> = {}) =>
	SELF.fetch(`${API}/export`, { headers: { Cookie: cookie, ...headers } });
const restore = (
	cookie: string,
	body: unknown,
	key: string | null = `k-${++seq}`,
	headers: Record<string, string> = {},
) =>
	SELF.fetch(`${API}/restore`, {
		method: "POST",
		headers: {
			Cookie: cookie,
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
			...(key ? { "Idempotency-Key": key } : {}),
			...headers,
		},
		body: typeof body === "string" ? body : JSON.stringify(body),
	});

describe("per-workspace export and restore (#541)", () => {
	let adminB = "";
	let adminDef = "";
	let cashierB = "";
	let both = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await run(
			"INSERT INTO workspaces (id, name, slug) VALUES ('ws-wb', 'Branch WB', 'wb')",
		);
		await run(
			"INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES ('role-wb-admin', 'ws-wb', 'wb-admin', '[\"settings.manage\"]', 0), ('role-wb-cashier', 'ws-wb', 'wb-cashier', '[]', 0)",
		);
		await seedUser("wb-admin", "cashier");
		await seedUser("wb-cashier", "cashier");
		await seedUser("wb-def", "admin");
		await seedUser("wb-both", "admin");
		await run(
			"DELETE FROM workspace_members WHERE user_id IN ('wb-admin', 'wb-cashier')",
		);
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-wb', 'wb-admin', 'role-wb-admin'), ('ws-wb', 'wb-cashier', 'role-wb-cashier'), ('ws-wb', 'wb-both', 'role-wb-admin')",
		);
		// default workspace data that must never leak into or be touched by ws-wb
		await run(
			"INSERT INTO categories (workspace_id, name) VALUES ('default', 'DEF-cat')",
		);
		await run(
			"INSERT INTO products (id, workspace_id, name, price, stock) VALUES ('def-prod', 'default', 'DEF-product', 1000, 5)",
		);
		await run(
			"INSERT INTO customers (id, workspace_id, name, phone) VALUES ('def-cust', 'default', 'DEF-customer', '0811')",
		);
		await run(
			"INSERT INTO settings (workspace_id, key, value) VALUES ('default', 'midtrans', '{\"serverKeyEnc\":\"DEF-secret\"}')",
		);
		// ws-wb data
		await run(
			"INSERT INTO categories (workspace_id, name, description) VALUES ('ws-wb', 'WB-cat', 'desc')",
		);
		await run(
			"INSERT INTO payment_methods (workspace_id, name) VALUES ('ws-wb', 'WB-pay')",
		);
		await run(
			"INSERT INTO products (id, workspace_id, name, price, stock, category_id) VALUES ('wb-prod', 'ws-wb', 'WB-product', 2500, 7, (SELECT id FROM categories WHERE workspace_id = 'ws-wb' AND name = 'WB-cat'))",
		);
		await run(
			"INSERT INTO product_options (id, workspace_id, product_id, name, additional_price) VALUES ('wb-opt', 'ws-wb', 'wb-prod', 'WB-opt', 500)",
		);
		await run(
			"INSERT INTO customers (id, workspace_id, name, phone) VALUES ('wb-cust', 'ws-wb', 'WB-customer', '0822')",
		);
		await run(
			"INSERT INTO shifts (id, workspace_id, user_id, status) VALUES ('wb-shift', 'ws-wb', 'wb-admin', 'closed')",
		);
		await run(
			"INSERT INTO orders (id, workspace_id, order_number, user_id, customer_id, shift_id, status, gross_total, net_total, payment_method_id) VALUES ('wb-order', 'ws-wb', 'WB-001', 'wb-admin', 'wb-cust', 'wb-shift', 'paid', 3000, 3000, (SELECT id FROM payment_methods WHERE workspace_id = 'ws-wb' AND name = 'WB-pay'))",
		);
		await run(
			"INSERT INTO order_items (id, workspace_id, order_id, product_id, product_name, price_at_sale, subtotal, net_subtotal) VALUES ('wb-item', 'ws-wb', 'wb-order', 'wb-prod', 'WB-product', 2500, 2500, 2500)",
		);
		await run(
			"INSERT INTO order_item_options (id, workspace_id, order_item_id, product_option_id, option_name, price_at_sale) VALUES ('wb-ioo', 'ws-wb', 'wb-item', 'wb-opt', 'WB-opt', 500)",
		);
		await run(
			"INSERT INTO settings (workspace_id, key, value) VALUES ('ws-wb', 'branding', '{\"storeName\":\"WB store\"}'), ('ws-wb', 'midtrans', '{\"serverKeyEnc\":\"WB-secret\"}'), ('ws-wb', 'backup', '{\"daily\":1}')",
		);
		adminB = await signInCookie("wb-admin@example.com");
		cashierB = await signInCookie("wb-cashier@example.com");
		adminDef = await signInCookie("wb-def@example.com");
		both = await signInCookie("wb-both@example.com");
	});

	// PNTC: WBK-P01
	it("WBK-P01 export holds only the active workspace, with no secrets or other workspace's rows", async () => {
		const res = await exportOf(adminB);
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("no-store");
		const text = await res.text();
		expect(text).not.toContain("DEF-");
		expect(text).not.toContain("secret");
		expect(text).not.toContain("workspaceId");
		const file = JSON.parse(text);
		expect(file.format).toBe("pos-kasir.workspace-export");
		// every column an export emits must be known to the restore schema (a new secret column fails here)
		expect(workspaceBackupFile.safeParse(file).success).toBe(true);
		const d = file.data;
		expect(d.products.map((p: { id: string }) => p.id)).toEqual(["wb-prod"]);
		expect(d.products[0].categoryName).toBe("WB-cat");
		expect(d.orders[0].paymentMethodName).toBe("WB-pay");
		expect(d.categories.map((c: { name: string }) => c.name)).toEqual([
			"WB-cat",
		]);
		expect(d.settings.map((s: { key: string }) => s.key)).toEqual(["branding"]);
		for (const k of [
			"customers",
			"shifts",
			"orders",
			"orderItems",
			"orderItemOptions",
			"productOptions",
		])
			expect(d[k]).toHaveLength(1);

		// a user of both workspaces gets whichever one is selected
		const viaDefault = await (
			await exportOf(both, { "X-Workspace-Id": "default" })
		).text();
		expect(viaDefault).toContain("DEF-product");
		expect(viaDefault).not.toContain("WB-product");
	});

	// PNTC: WBK-P02
	it("WBK-P02 restore replaces the active workspace from its export, keeps ids, leaves default untouched, and is idempotent", async () => {
		const file = JSON.parse(await (await exportOf(adminB)).text());
		await run("DELETE FROM order_item_options WHERE workspace_id = 'ws-wb'");
		await run("DELETE FROM order_items WHERE workspace_id = 'ws-wb'");
		await run("DELETE FROM orders WHERE workspace_id = 'ws-wb'");
		await run("DELETE FROM products WHERE workspace_id = 'ws-wb'");
		await run("UPDATE customers SET name = 'changed' WHERE id = 'wb-cust'");
		await run(
			"DELETE FROM settings WHERE workspace_id = 'ws-wb' AND key = 'branding'",
		);
		const defBefore = {
			products: await count("products", "default"),
			cats: await count("categories", "default"),
		};

		const first = await restore(adminB, file, "same-key");
		expect(first.status).toBe(200);
		const firstBody = (await first.json()) as { data: { orders: number } };
		expect(firstBody.data.orders).toBe(1);
		const replay = await restore(adminB, file, "same-key");
		expect(replay.status).toBe(200);
		expect(await replay.json()).toEqual(firstBody);
		expect(
			(await restore(adminB, { ...file, exportedAt: "x" }, "same-key")).status,
		).toBe(422);

		const again = JSON.parse(await (await exportOf(adminB)).text());
		expect(again.data).toEqual(file.data);
		const order = await db()
			.prepare(
				"SELECT payment_method_id AS p FROM orders WHERE id = 'wb-order'",
			)
			.first<{ p: number }>();
		const pay = await db()
			.prepare("SELECT id FROM payment_methods WHERE workspace_id = 'ws-wb'")
			.first<{ id: number }>();
		expect(order?.p).toBe(pay?.id);
		expect(await count("products", "ws-wb")).toBe(1);
		expect(await count("products", "default")).toBe(defBefore.products);
		expect(await count("categories", "default")).toBe(defBefore.cats);
		const def = await (await exportOf(adminDef)).text();
		expect(def).toContain("DEF-product");
		expect(def).not.toContain("WB-");
	});

	// PNTC: WBK-N01
	it("WBK-N01 restore never overwrites another workspace: an id owned by default aborts everything with 409", async () => {
		const file = JSON.parse(await (await exportOf(adminB)).text());
		file.data.products[0].id = "def-prod";
		file.data.orderItems[0].productId = "def-prod";
		file.data.productOptions[0].productId = "def-prod";
		file.data.stockHistory = [];
		const res = await restore(adminB, file);
		expect(res.status).toBe(409);
		const defProd = await db()
			.prepare(
				"SELECT name, workspace_id, stock FROM products WHERE id = 'def-prod'",
			)
			.first();
		expect(defProd).toEqual({
			name: "DEF-product",
			workspace_id: "default",
			stock: 5,
		});
		// the batch rolled back: ws-wb is intact
		expect(await count("products", "ws-wb")).toBe(1);
		expect(await count("orders", "ws-wb")).toBe(1);
		// a failed restore releases the key for a retry
		expect(
			(await restore(adminB, JSON.parse(await (await exportOf(adminB)).text())))
				.status,
		).toBe(200);
	});

	// PNTC: WBK-N02
	it("WBK-N02 rejects bad input: schema, extra fields, broken references, secrets keys, oversize, missing Idempotency-Key", async () => {
		const good = JSON.parse(await (await exportOf(adminB)).text());
		const clone = () => structuredClone(good);
		const bad = async (mutate: (f: ReturnType<typeof clone>) => void) => {
			const f = clone();
			mutate(f);
			return (await restore(adminB, f)).status;
		};
		expect(
			await bad((f) => {
				f.version = 2;
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.products[0].price = "free";
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.products[0].workspaceId = "default";
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.extra = [];
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.orderItems[0].orderId = "nope";
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.orders[0].paymentMethodName = "nope";
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.settings[0].key = "midtrans";
			}),
		).toBe(400);
		expect(
			await bad((f) => {
				f.data.settings[0].key = "backup";
			}),
		).toBe(400);
		for (const mutate of [
			(f: typeof good) => {
				f.data.products[0].price = -1;
			},
			(f: typeof good) => {
				f.data.orderItems[0].quantity = -1;
			},
			(f: typeof good) => {
				f.data.orders[0].netTotal = -5;
			},
		])
			expect(await bad(mutate)).toBe(400);
		expect((await restore(adminB, "{not json")).status).toBe(400);
		expect((await restore(adminB, "[]")).status).toBe(400);
		expect((await restore(adminB, good, null)).status).toBe(400);
		const big = JSON.stringify({
			pad: "x".repeat(WORKSPACE_RESTORE_MAX_BYTES),
		});
		expect((await restore(adminB, big)).status).toBe(413);
		expect(await count("products", "ws-wb")).toBe(1);
	});

	// PNTC: WBK-N04
	it("WBK-N04 refuses an export the restore would reject (over 4 MiB) with a clear 413 and no file", async () => {
		await run(
			"INSERT INTO workspaces (id, name, slug) VALUES ('ws-big', 'Big', 'big')",
		);
		await run(
			"INSERT INTO roles (id, workspace_id, name, permissions, is_system) VALUES ('role-big-admin', 'ws-big', 'big-admin', '[\"settings.manage\"]', 0)",
		);
		await run(
			"INSERT INTO workspace_members (workspace_id, user_id, role_id) VALUES ('ws-big', 'wb-both', 'role-big-admin')",
		);
		await run(
			"WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 2200) INSERT INTO products (id, workspace_id, name, price, stock) SELECT 'big-' || n, 'ws-big', hex(zeroblob(1000)), 1, 0 FROM c",
		);
		const res = await exportOf(both, { "X-Workspace-Id": "ws-big" });
		expect(res.status).toBe(413);
		expect(res.headers.get("content-disposition")).toBeNull();
		const body = (await res.json()) as {
			message: string;
			details?: { code?: string };
		};
		expect(body.details?.code).toBe("EXPORT_TOO_LARGE");
		expect(body.message).toContain("could not be restored");
		expect(JSON.stringify(body)).not.toContain("big-1");
	});

	// PNTC: WBK-N05
	it("WBK-N05 two open shifts that collide after the user remap are a specific 400, not a misleading 409", async () => {
		const file = JSON.parse(await (await exportOf(adminB)).text());
		const shift = file.data.shifts[0];
		file.data.shifts = ["a", "b"].map((x) => ({
			...shift,
			id: `ghost-shift-${x}`,
			userId: `ghost-${x}`,
			status: "open",
		}));
		file.data.cashTransactions = [];
		file.data.orders = [];
		file.data.orderItems = [];
		file.data.orderItemOptions = [];
		const res = await restore(adminB, file);
		expect(res.status).toBe(400);
		expect(
			((await res.json()) as { details?: { code?: string } }).details?.code,
		).toBe("SHIFT_OPEN_CONFLICT");
		expect(await count("shifts", "ws-wb")).toBe(1);
		// a single open shift of a non-member is mapped to the restorer and restores fine
		file.data.shifts = [file.data.shifts[0]];
		expect((await restore(adminB, file)).status).toBe(200);
	});

	// PNTC: WBK-N03
	it("WBK-N03 needs settings.manage in the active workspace; the instance-wide routes stay default only", async () => {
		const file = JSON.parse(await (await exportOf(adminB)).text());
		expect((await exportOf(cashierB)).status).toBe(403);
		expect((await restore(cashierB, file)).status).toBe(403);
		expect((await SELF.fetch(`${API}/export`)).status).toBe(401);
		expect(
			(await SELF.fetch(`${API}/restore`, { method: "POST" })).status,
		).toBe(401);
		// settings.manage in another workspace does not carry over: `both` is admin in default and ws-wb, selects default
		expect((await exportOf(both, { "X-Workspace-Id": "ws-wb" })).status).toBe(
			200,
		);
		expect(
			(await exportOf(cashierB, { "X-Workspace-Id": "default" })).status,
		).toBe(403);
		// the restore for ws-wb sent by an admin who selected default writes default, never ws-wb
		const defBefore = await count("products", "default");
		const res = await restore(both, file, undefined, {
			"X-Workspace-Id": "default",
		});
		expect(res.status).toBe(409);
		expect(await count("products", "default")).toBe(defBefore);
		// non-default admin on the instance-wide route
		const r = await SELF.fetch("http://localhost:8787/api/v1/backups", {
			headers: { Cookie: adminB },
		});
		expect(r.status).toBe(403);
	});
});
