/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { eq } from "drizzle-orm";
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
			d1().prepare("INSERT INTO workspaces (id, name) VALUES ('ws-a', 'A')"),
			d1().prepare("INSERT INTO workspaces (id, name) VALUES ('ws-b', 'B')"),
			d1().prepare(
				"INSERT INTO categories (workspace_id, name) VALUES ('ws-a', 'a1'), ('ws-b', 'b1'), ('default', 'd1')",
			),
		]);
	});

	it("select returns only the current workspace rows", async () => {
		expect(await names("ws-a")).toEqual(["a1"]);
		expect(await names("ws-b")).toEqual(["b1"]);
	});

	it("falls back to the default workspace when none is set", async () => {
		expect(await names()).toEqual(["d1"]);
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
		expect(await names()).toEqual(["d1"]);
	});

	it("passes through tables without workspace_id", async () => {
		const rows = await createWorkspaceDb(ctx("ws-a"))
			.select()
			.from(schema.workspaces);
		expect(rows.map((r) => r.id).sort()).toEqual(["default", "ws-a", "ws-b"]);
	});

	it("unordered list routes keep id order (workspace index must not reorder them)", async () => {
		await d1().exec(
			"INSERT INTO payment_methods (id, name, is_active) VALUES (1, 'Z', 1), (2, 'M', 1), (3, 'A', 1)",
		);
		const cookie = await seedAndSignIn("ws-order", "manager", { name: "m" });
		const res = await SELF.fetch(
			"http://localhost:8787/api/v1/payment-methods",
			{
				headers: { Cookie: cookie },
			},
		);
		const { data } = (await res.json()) as { data: { id: number }[] };
		const ids = data.map((m) => m.id);
		expect(ids).toEqual([1, 2, 3]);

		expect(ids).toEqual([...ids].sort((a, b) => a - b));
	});
});
