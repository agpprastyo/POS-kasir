/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { customer } from "@pos-kasir/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

type Fail = { success: boolean; message: string; details?: unknown };

describe("customer validation", () => {
	let mgr = "";
	let cashier = "";
	let customerId = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/customers${path}`, {
			method,
			headers: { Cookie: mgr, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const expect400 = async (res: Response, field: string) => {
		expect(res.status).toBe(400);
		const body = (await res.json()) as Fail;
		expect(body).toMatchObject({ success: false, message: "Validation error" });
		expect(body.details).toMatchObject({
			fieldErrors: { [field]: expect.any(Array) },
		});
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedAndSignIn("mgr-cust", "manager", { name: "m" });
		cashier = await seedAndSignIn("cash-cust", "cashier", { name: "m" });
		const res = await call("POST", "", { name: "Ani" });
		expect(res.status).toBe(201);
		customerId = customer.parse(
			((await res.json()) as { data: unknown }).data,
		).id;
	});

	it("POST /customers without name: 400", async () => {
		await expect400(await call("POST", "", { phone: "0812" }), "name");
	});

	it("POST /customers with bad email: 400", async () => {
		await expect400(
			await call("POST", "", { name: "X", email: "nope" }),
			"email",
		);
	});

	it("PUT /customers/:id with wrong type: 400", async () => {
		await expect400(await call("PUT", `/${customerId}`, { name: 1 }), "name");
	});

	it("GET /customers rows match the shared schema", async () => {
		const res = await call("GET", "");
		const rows = ((await res.json()) as { data: unknown[] }).data;
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) customer.parse(r);
	});

	it("CUST-P01 distinct phones create; PUT keeping own phone: 200", async () => {
		for (const phone of ["0811", "0822"]) {
			const res = await call("POST", "", { name: "P", phone });
			expect(res.status).toBe(201);
		}
		const res = await call("POST", "", { name: "Own", phone: "0833" });
		const own = customer.parse(((await res.json()) as { data: unknown }).data);
		const put = await call("PUT", `/${own.id}`, {
			name: "Own2",
			phone: "0833",
		});
		expect(put.status).toBe(200);
	});

	it("CUST-N01 duplicate phone on POST: 409, no row or activity added", async () => {
		await call("POST", "", { name: "Dup", phone: "0899" });
		const count = async (sql: string) =>
			(await db().prepare(sql).first<{ n: number }>())?.n;
		const rows = "SELECT count(*) n FROM customers";
		const logs =
			"SELECT count(*) n FROM activity_logs WHERE entity_type = 'CUSTOMER'";
		const [r0, l0] = [await count(rows), await count(logs)];
		const res = await call("POST", "", { name: "Dup2", phone: "0899" });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			success: false,
			message: "Phone already registered",
		});
		expect(await count(rows)).toBe(r0);
		expect(await count(logs)).toBe(l0);
	});

	it("CUST-N02 PUT to another customer's phone: 409, row unchanged", async () => {
		await call("POST", "", { name: "Taken", phone: "0877" });
		const res = await call("POST", "", { name: "Mover", phone: "0866" });
		const mover = customer.parse(
			((await res.json()) as { data: unknown }).data,
		);
		const put = await call("PUT", `/${mover.id}`, { phone: "0877" });
		expect(put.status).toBe(409);
		expect(await put.json()).toMatchObject({
			message: "Phone already registered",
		});
		const after = await call("GET", `/${mover.id}`);
		expect(
			((await after.json()) as { data: { phone: string } }).data.phone,
		).toBe("0866");
	});

	it("CUST-N03 PUT unknown id: 404", async () => {
		const res = await call("PUT", "/nope", { name: "X" });
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ message: "Customer not found" });
	});

	// PNTC: CUST-N04
	it("CUST-N04 GET unknown id: 404", async () => {
		const res = await call("GET", "/nope");
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({ message: "Customer not found" });
	});

	// PNTC: CUST-N05
	it("CUST-N05 cashier 403 and anonymous 401 on POST/PUT; nothing written", async () => {
		const count = async () =>
			(
				await db()
					.prepare("SELECT count(*) n FROM customers WHERE name = 'Nope'")
					.first<{ n: number }>()
			)?.n;
		for (const [method, path] of [
			["POST", ""],
			["PUT", `/${customerId}`],
		] as const) {
			for (const [cookie, status] of [
				[cashier, 403],
				["", 401],
			] as const) {
				const res = await SELF.fetch(`${API}/customers${path}`, {
					method,
					headers: { Cookie: cookie, "Content-Type": "application/json" },
					body: JSON.stringify({ name: "Nope" }),
				});
				expect(res.status).toBe(status);
			}
		}
		expect(await count()).toBe(0);
		const after = await call("GET", `/${customerId}`);
		expect(((await after.json()) as { data: { name: string } }).data.name).toBe(
			"Ani",
		);
	});

	describe("DELETE /customers/:id (#646)", () => {
		const del = (
			id: string,
			cookie = mgr,
			headers: Record<string, string> = {},
		) =>
			SELF.fetch(`${API}/customers/${id}`, {
				method: "DELETE",
				headers: { Cookie: cookie, ...headers },
			});
		const exists = async (id: string) =>
			(
				await db()
					.prepare("SELECT count(*) n FROM customers WHERE id = ?")
					.bind(id)
					.first<{ n: number }>()
			)?.n === 1;
		const seed = (id: string, ws = "default") =>
			db()
				.prepare(
					"INSERT INTO customers (id, workspace_id, name) VALUES (?, ?, 'Del')",
				)
				.bind(id, ws)
				.run();

		// PNTC: CUST-P03
		it("CUST-P03 customer without orders: 200, row gone, DELETE_CUSTOMER logged with id only", async () => {
			await seed("c-del-ok");
			const res = await del("c-del-ok");
			expect(res.status).toBe(200);
			expect(await res.json()).toMatchObject({ success: true });
			expect(await exists("c-del-ok")).toBe(false);
			const log = await db()
				.prepare(
					"SELECT action_type, details FROM activity_logs WHERE entity_type = 'CUSTOMER' AND entity_id = 'c-del-ok'",
				)
				.first<{ action_type: string; details: string | null }>();
			expect(log).toEqual({ action_type: "DELETE", details: null });
		});

		// PNTC: CUST-N07
		it("CUST-N07 role without customer.delete: 403, row kept; no session: 401", async () => {
			await seed("c-del-403");
			expect((await del("c-del-403", cashier)).status).toBe(403);
			expect(
				(await SELF.fetch(`${API}/customers/c-del-403`, { method: "DELETE" }))
					.status,
			).toBe(401);
			expect(await exists("c-del-403")).toBe(true);
		});

		// PNTC: CUST-N08
		it("CUST-N08 customer of another workspace: 404, row kept", async () => {
			await db()
				.prepare(
					"INSERT OR IGNORE INTO workspaces (id, name, slug) VALUES ('ws-b', 'B', 'b')",
				)
				.run();
			await seed("c-del-b", "ws-b");
			const res = await del("c-del-b");
			expect(res.status).toBe(404);
			expect(await res.json()).toMatchObject({ message: "Customer not found" });
			expect(await exists("c-del-b")).toBe(true);
		});

		// PNTC: CUST-N09
		it("CUST-N09 unknown id: 404", async () => {
			expect((await del("nope")).status).toBe(404);
		});

		// PNTC: CUST-N10
		it("CUST-N10 customer with orders: 409, row, order and log untouched", async () => {
			await seed("c-del-409");
			await db()
				.prepare(
					"INSERT INTO orders (id, order_number, status, net_total, customer_id) VALUES ('o-del-409', 'DEL-1', 'paid', 1000, 'c-del-409')",
				)
				.run();
			const res = await del("c-del-409");
			expect(res.status).toBe(409);
			expect(await res.json()).toMatchObject({
				success: false,
				message: "Customer has orders and cannot be deleted",
			});
			expect(await exists("c-del-409")).toBe(true);
			const order = await db()
				.prepare("SELECT customer_id FROM orders WHERE id = 'o-del-409'")
				.first();
			expect(order).toEqual({ customer_id: "c-del-409" });
			const logs = await db()
				.prepare(
					"SELECT count(*) n FROM activity_logs WHERE entity_id = 'c-del-409'",
				)
				.first<{ n: number }>();
			expect(logs?.n).toBe(0);
		});
	});
});

describe("customers search", () => {
	let mgr = "";
	const list = async (qs: string) => {
		const res = await SELF.fetch(`${API}/customers${qs}`, {
			headers: { Cookie: mgr },
		});
		return {
			res,
			rows: ((await res.json()) as { data: { id: string; name: string }[] })
				.data,
		};
	};
	const add = (id: string, name: string, phone: string, createdAt: string) =>
		db()
			.prepare(
				"INSERT INTO customers (id, name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
			)
			.bind(id, name, phone, createdAt, createdAt)
			.run();

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		mgr = await seedAndSignIn("mgr-cust-q", "manager", { name: "m" });
		await add("s1", "Budi Santoso", "087811110001", "2099-01-01T00:00:01Z");
		await add("s2", "Wandi Kusuma", "087811110002", "2099-01-01T00:00:02Z");
		await add("s3", "ANDINI Putri", "081200000003", "2099-01-01T00:00:03Z");
		await add("s4", "100% Fresh", "081200000004", "2099-01-01T00:00:04Z");
		await add("s5", "Under_score", "081200000005", "2099-01-01T00:00:05Z");
	});

	// PNTC: CUST-P02
	it("CUST-P02 q matches phone or partial name, ordered, limit respected", async () => {
		const phone = await list("?q=0878111");
		expect(phone.res.status).toBe(200);
		expect(phone.rows.map((r) => r.id)).toEqual(["s1", "s2"]);
		const name = await list("?q=ndi");
		expect(name.rows.map((r) => r.id)).toEqual(["s3", "s2"]);
		const limited = await list("?q=0878111&limit=1");
		expect(limited.rows.map((r) => r.id)).toEqual(["s1"]);
		const byId = await SELF.fetch(`${API}/customers/s1`, {
			headers: { Cookie: mgr },
		});
		expect(byId.status).toBe(200);
	});

	// PNTC: CUST-N06
	it("CUST-N06 short q recent list, limit clamped, no match empty, wildcards literal", async () => {
		const short = await list("?q=a");
		expect(short.res.status).toBe(200);
		expect(short.rows.slice(0, 5).map((r) => r.id)).toEqual([
			"s5",
			"s4",
			"s3",
			"s2",
			"s1",
		]);
		const small = await list("?q=a&limit=2");
		expect(small.rows).toHaveLength(2);
		const filler = Array.from(
			{ length: 101 },
			(_, i) =>
				`INSERT INTO customers (id, name) VALUES ('f${i}', 'Filler ${i}')`,
		);
		await db().batch(filler.map((sql) => db().prepare(sql)));
		expect((await list("?limit=1000")).rows).toHaveLength(100);
		expect((await list("")).rows.length).toBeGreaterThan(100);
		expect((await list("?q=zzzz")).rows).toEqual([]);
		expect((await list("?q=%25%25")).rows).toEqual([]);
		expect((await list("?q=0%25")).rows.map((r) => r.id)).toEqual(["s4"]);
		expect((await list("?q=r_s")).rows.map((r) => r.id)).toEqual(["s5"]);
		expect((await list("?q=%5C%5C")).rows).toEqual([]);
		const bad = await list("?limit=0");
		expect(bad.res.status).toBe(400);
	});
});
