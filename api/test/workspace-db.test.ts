/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { beforeAll, describe, expect, it } from "vitest";
import { schema } from "../src/db";
import { createWorkspaceDb } from "../src/lib/db";
import type { AppEnv } from "../src/types";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const d1 = () => (env as TestEnv).DB;

const ctx = (workspaceId?: string) =>
	({
		env,
		get: (k: string) => (k === "workspaceId" ? workspaceId : undefined),
	}) as unknown as Context<AppEnv>;

const names = async (ws?: string) =>
	(await createWorkspaceDb(ctx(ws)).select().from(schema.categories))
		.map((r) => r.name)
		.sort();

describe("createWorkspaceDb (#529)", () => {
	beforeAll(async () => {
		await applyD1Migrations(d1(), (env as TestEnv).TEST_MIGRATIONS);
		await d1().batch([
			d1().prepare(
				"INSERT INTO workspaces (id, name, slug) VALUES ('ws-a', 'A', 'a')",
			),
			d1().prepare(
				"INSERT INTO workspaces (id, name, slug) VALUES ('ws-b', 'B', 'b')",
			),
			d1().prepare(
				"INSERT INTO categories (workspace_id, name) VALUES ('ws-a', 'a1'), ('ws-b', 'b1'), ('default', 'd1')",
			),
		]);
	});

	it("select returns only the current workspace rows", async () => {
		expect(await names("ws-a")).toEqual(["a1"]);
		expect(await names("ws-b")).toEqual(["b1"]);
	});

	it("fails closed when no workspace is set", () => {
		expect(() => createWorkspaceDb(ctx())).toThrow(/workspaceId not set/);
	});

	it("insert().select() on a scoped table throws; unscoped tables pass", () => {
		const db = createWorkspaceDb(ctx("ws-a"));
		expect(() => db.insert(schema.categories).select(sql`SELECT 1`)).toThrow(
			/insertSelect/,
		);
		expect(() =>
			db.insert(schema.workspaces).select(sql`SELECT 'x', 'y', '', ''`),
		).not.toThrow();
	});

	it("later where() clauses stay inside the workspace", async () => {
		const db = createWorkspaceDb(ctx("ws-a"));
		const rows = await db
			.select()
			.from(schema.categories)
			.where(eq(schema.categories.name, "b1"));
		expect(rows).toEqual([]);
	});

	it("insert fills workspace_id (single row and array)", async () => {
		const db = createWorkspaceDb(ctx("ws-a"));
		const [one] = await db
			.insert(schema.categories)
			.values({ name: "a2" })
			.returning();
		expect(one?.workspaceId).toBe("ws-a");
		const many = await db
			.insert(schema.categories)
			.values([{ name: "a3" }, { name: "a4" }])
			.returning();
		expect(many.map((r) => r.workspaceId)).toEqual(["ws-a", "ws-a"]);
	});

	it("insert cannot target another workspace", async () => {
		const db = createWorkspaceDb(ctx("ws-a"));
		const [row] = await db
			.insert(schema.categories)
			.values({ name: "a5", workspaceId: "ws-b" })
			.returning();
		expect(row?.workspaceId).toBe("ws-a");
	});

	it("update does not touch other workspaces", async () => {
		const [victim] = await createWorkspaceDb(ctx("ws-b"))
			.select()
			.from(schema.categories);
		const updated = await createWorkspaceDb(ctx("ws-a"))
			.update(schema.categories)
			.set({ name: "hacked" })
			.where(eq(schema.categories.id, victim?.id ?? -1))
			.returning();
		expect(updated).toEqual([]);
		expect(await names("ws-b")).toEqual(["b1"]);
	});

	it("delete does not touch other workspaces", async () => {
		await createWorkspaceDb(ctx("ws-a")).delete(schema.categories);
		expect(await names("ws-a")).toEqual([]);
		expect(await names("ws-b")).toEqual(["b1"]);
		expect(await names("default")).toEqual(["d1"]);
	});

	it("passes through tables without workspace_id", async () => {
		const rows = await createWorkspaceDb(ctx("ws-a"))
			.select()
			.from(schema.workspaces);
		expect(rows.map((r) => r.id).sort()).toEqual(["default", "ws-a", "ws-b"]);
	});

	describe("list routes keep insertion order (workspace index must not reorder them)", () => {
		let cookie = "";
		const list = async (path: string) => {
			const res = await SELF.fetch(`http://localhost:8787/api/v1${path}`, {
				headers: { Cookie: cookie },
			});
			expect(res.status).toBe(200);
			return (
				(await res.json()) as { data: { id: string | number }[] }
			).data.map((r) => r.id);
		};

		beforeAll(async () => {
			cookie = await seedAndSignIn("ws-order", "super_admin", {
				name: "m",
				roleId: "role-super-admin",
			});
			// Reverse-sorted sku / name / order_number: an index walk would reorder these.
			await d1().batch([
				d1().prepare(
					"INSERT INTO payment_methods (id, name, is_active) VALUES (1, 'Z', 1), (2, 'M', 1), (3, 'A', 1)",
				),
				d1().prepare(
					"INSERT INTO products (id, name, price, stock, sku, deleted_at) VALUES ('p1', 'p1', 1, 1, 'Z', NULL), ('p2', 'p2', 1, 1, NULL, NULL), ('p3', 'p3', 1, 1, 'A', NULL), ('t1', 't1', 1, 1, 'Y', datetime('now')), ('t2', 't2', 1, 1, NULL, datetime('now')), ('t3', 't3', 1, 1, 'B', datetime('now'))",
				),
				d1().prepare(
					"INSERT INTO orders (id, order_number, status, created_at) VALUES ('o1', 'Z', 'paid', '2026-01-01 00:00:01'), ('o2', 'M', 'paid', '2026-01-01 00:00:02'), ('o3', 'A', 'paid', '2026-01-01 00:00:03')",
				),
			]);
		});

		it("payment-methods", async () => {
			expect(await list("/payment-methods")).toEqual([1, 2, 3]);
		});
		it("products (legacy no-paging branch)", async () => {
			expect(await list("/products")).toEqual(["p1", "p2", "p3"]);
		});
		it("products/trash", async () => {
			expect(await list("/products/trash")).toEqual(["t1", "t2", "t3"]);
		});
		it("reports/low-stock", async () => {
			expect(await list("/reports/low-stock")).toEqual(["p1", "p2", "p3"]);
		});
		it("reports/sales", async () => {
			expect(await list("/reports/sales")).toEqual(["o1", "o2", "o3"]);
		});
	});
});
