/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

type ImportRes = {
	data: {
		created: number;
		updated: number;
		errors: Array<{ row: number; message: string }>;
	};
};

describe("POST /products/import", () => {
	let mgr = "";
	let cashier = "";
	const imp = (csv: unknown, upsertBySku = false, cookie = mgr) =>
		SELF.fetch(`${API}/products/import`, {
			method: "POST",
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify({ csv, upsertBySku }),
		});
	const count = async (sql: string) =>
		(await db().prepare(sql).first<{ n: number }>())?.n;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedAndSignIn("mgr-imp", "manager", { name: "m" });
		cashier = await seedAndSignIn("csh-imp", "cashier", { name: "c" });
	});

	it("cashier is forbidden", async () => {
		expect((await imp("name,price\nA,1", false, cashier)).status).toBe(403);
	});

	it("rejects invalid payload", async () => {
		expect((await imp(123)).status).toBe(400);
		expect((await imp("")).status).toBe(400);
	});

	it("rejects header only csv", async () => {
		expect((await imp("name,price")).status).toBe(400);
	});

	it("rejects csv without required columns", async () => {
		expect((await imp("name,sku\nA,x")).status).toBe(400);
	});

	it("rejects more than 200 rows", async () => {
		const rows = Array.from({ length: 201 }, (_, i) => `P${i},1`).join("\n");
		expect((await imp(`name,price\n${rows}`)).status).toBe(400);
	});

	it("rejects when every row is invalid", async () => {
		expect((await imp("name,price\n,10\nX,abc")).status).toBe(400);
	});

	it("reports per-row errors and imports valid rows with categories", async () => {
		const csv = [
			"name,price,category,sku,barcode,cost_price,stock",
			"Teh,5000,Minuman,SKU-T,8991,2000,10",
			"Kopi,7000,minuman,SKU-K,,3000,5",
			",1,,,,,",
			"Neg,-5,,,,,",
			"BadCost,10,,,,-1,",
			"BadStock,10,,,,1,1.5",
			"Polos,3000,,,,,",
		].join("\n");
		const res = await imp(csv);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as ImportRes;
		expect(data.created).toBe(3);
		expect(data.updated).toBe(0);
		expect(data.errors.map((e) => [e.row, e.message])).toEqual([
			[4, "Name is required"],
			[5, "Invalid price"],
			[6, "Invalid cost_price"],
			[7, "Invalid stock"],
		]);
		expect(
			await count("SELECT COUNT(*) AS n FROM categories WHERE name='Minuman'"),
		).toBe(1);
		expect(
			await count("SELECT COUNT(*) AS n FROM products WHERE sku='SKU-T'"),
		).toBe(1);
	});

	it("upsertBySku updates existing and creates new", async () => {
		await imp("name,price,sku,stock\nA,100,S1,1");
		const res = await imp(
			"name,price,sku,stock\nA2,200,S1,9\nB,300,S2,2\nC,400,,3",
			true,
		);
		const { data } = (await res.json()) as ImportRes;
		expect(data.updated).toBe(1);
		expect(data.created).toBe(2);
		const row = await db()
			.prepare("SELECT name, price, stock FROM products WHERE sku='S1'")
			.first<{ name: string; price: number; stock: number }>();
		expect(row).toEqual({ name: "A2", price: 200, stock: 9 });
	});
});
