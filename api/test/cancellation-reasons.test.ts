/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const API = `${BASE}/api/v1/cancellation-reasons`;

async function seedAndSignIn(
	id: string,
	role: "cashier" | "manager" | "admin",
) {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), 1, ?, ?)",
		)
		.bind(id, id, `${id}@example.com`, role, role, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
	const res = await SELF.fetch(`${BASE}/api/auth/sign-in/email`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({
			email: `${id}@example.com`,
			password: "password123",
		}),
	});
	expect(res.status).toBe(200);
	return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

type Reason = {
	id: number;
	reason: string;
	description: string | null;
	isActive: boolean;
};

describe("cancellation reasons CRUD", () => {
	const cookies: Record<string, string> = {};
	const call = (who: string, method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: cookies[who] ?? "",
				"Content-Type": "application/json",
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
	const list = async (who: string, path = "") =>
		((await (await call(who, "GET", path)).json()) as { data: Reason[] }).data;
	const create = async (reason: string) =>
		(
			(await (await call("admin", "POST", "", { reason })).json()) as {
				data: Reason;
			}
		).data;
	const logs = async (action: string, entityId: string) => {
		await vi.waitFor(async () => {
			const r = await db()
				.prepare(
					"SELECT details FROM activity_logs WHERE entity_type = 'CANCELLATION_REASON' AND action_type = ? AND entity_id = ?",
				)
				.bind(action, entityId)
				.all<{ details: string }>();
			expect(r.results.length).toBe(1);
		});
		return db()
			.prepare(
				"SELECT details FROM activity_logs WHERE entity_type = 'CANCELLATION_REASON' AND action_type = ? AND entity_id = ?",
			)
			.bind(action, entityId)
			.first<{ details: string }>();
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cookies.admin = await seedAndSignIn("cr-admin", "admin");
		cookies.manager = await seedAndSignIn("cr-mgr", "manager");
		cookies.cashier = await seedAndSignIn("cr-cash", "cashier");
	});

	// PNTC: CANR-N01
	it.each([
		["manager", "POST", "", { reason: "X" }],
		["cashier", "POST", "", { reason: "X" }],
		["manager", "PUT", "/1", { reason: "X" }],
		["cashier", "DELETE", "/1", undefined],
		["manager", "GET", "?all=1", undefined],
		["cashier", "GET", "?all=1", undefined],
	])("%s %s %s -> 403", async (who, method, path, body) => {
		const res = await call(who, method, path, body);
		expect(res.status).toBe(403);
	});

	// PNTC: CANR-N01
	it("401 without a session", async () => {
		expect((await SELF.fetch(API)).status).toBe(401);
	});

	// PNTC: CANR-P01
	it("admin creates (trimmed) and logs; cashier GET sees it", async () => {
		const res = await call("admin", "POST", "", {
			reason: "  Salah pesan  ",
			description: "  Pesanan keliru ",
		});
		expect(res.status).toBe(201);
		const row = ((await res.json()) as { data: Reason }).data;
		expect(row).toMatchObject({
			reason: "Salah pesan",
			description: "Pesanan keliru",
			isActive: true,
		});
		expect((await list("cashier")).map((r) => r.reason)).toContain(
			"Salah pesan",
		);
		expect(
			JSON.parse((await logs("CREATE", String(row.id)))?.details ?? ""),
		).toEqual({
			reason: "Salah pesan",
		});
	});

	it.each([
		["empty", { reason: "" }],
		["blank", { reason: "   " }],
		["missing", {}],
		["too long", { reason: "x".repeat(101) }],
		["not a string", { reason: 5 }],
	])("POST 400 on invalid name (%s)", async (_n, body) => {
		expect((await call("admin", "POST", "", body)).status).toBe(400);
	});

	// PNTC: CANR-N02
	it("POST 400 on a body that is not JSON", async () => {
		const res = await SELF.fetch(API, {
			method: "POST",
			headers: {
				Cookie: cookies.admin ?? "",
				"Content-Type": "application/json",
			},
			body: "nope",
		});
		expect(res.status).toBe(400);
	});

	// PNTC: CANR-N02
	it("accepts exactly 100 chars", async () => {
		expect(
			(await call("admin", "POST", "", { reason: "y".repeat(100) })).status,
		).toBe(201);
	});

	// PNTC: CANR-N03
	it("POST 409 on duplicate, case-insensitive and trimmed", async () => {
		await create("Dobel");
		expect((await call("admin", "POST", "", { reason: "dobel " })).status).toBe(
			409,
		);
		expect((await call("admin", "POST", "", { reason: "DOBEL" })).status).toBe(
			409,
		);
	});

	// PNTC: CANR-P04, CANR-N02, CANR-N03, CANR-N04
	it("PUT updates, logs, keeps own name, 409 on another's name, 404 unknown", async () => {
		const a = await create("Awal");
		const b = await create("Lain");
		const ok = await call("admin", "PUT", `/${a.id}`, {
			reason: "awal",
			description: "baru",
		});
		expect(ok.status).toBe(200);
		expect(((await ok.json()) as { data: Reason }).data).toMatchObject({
			reason: "awal",
			description: "baru",
		});
		expect(
			JSON.parse((await logs("UPDATE", String(a.id)))?.details ?? ""),
		).toMatchObject({
			reason: "awal",
		});
		expect(
			(await call("admin", "PUT", `/${b.id}`, { reason: "AWAL" })).status,
		).toBe(409);
		expect(
			(await call("admin", "PUT", "/99999", { reason: "Hantu" })).status,
		).toBe(404);
		expect(
			(await call("admin", "PUT", `/${a.id}`, { reason: "" })).status,
		).toBe(400);
	});

	// PNTC: CANR-P02, CANR-P03, CANR-P04
	it("PUT without isActive keeps it; isActive false hides from active-only GET", async () => {
		const r = await create("Toggle");
		await call("admin", "PUT", `/${r.id}`, {
			reason: "Toggle",
			description: "d",
		});
		expect((await list("cashier")).some((x) => x.id === r.id)).toBe(true);

		const off = await call("admin", "PUT", `/${r.id}`, {
			reason: "Toggle",
			isActive: false,
		});
		expect(((await off.json()) as { data: Reason }).data.isActive).toBe(false);
		expect((await list("cashier")).some((x) => x.id === r.id)).toBe(false);
		expect((await list("admin")).some((x) => x.id === r.id)).toBe(false);
		const all = await list("admin", "?all=1");
		expect(all.find((x) => x.id === r.id)?.isActive).toBe(false);

		await call("admin", "PUT", `/${r.id}`, {
			reason: "Toggle",
			isActive: true,
		});
		expect((await list("cashier")).some((x) => x.id === r.id)).toBe(true);
	});

	// PNTC: CANR-P05
	it("DELETE hard-deletes an unused reason and logs mode", async () => {
		const r = await create("Sekali pakai");
		const res = await call("admin", "DELETE", `/${r.id}`);
		expect(res.status).toBe(200);
		expect(((await res.json()) as { data: unknown }).data).toEqual({
			id: r.id,
			mode: "hard",
		});
		expect((await list("admin", "?all=1")).some((x) => x.id === r.id)).toBe(
			false,
		);
		expect(
			JSON.parse((await logs("DELETE", String(r.id)))?.details ?? ""),
		).toEqual({
			reason: "Sekali pakai",
			mode: "hard",
		});
	});

	// PNTC: CANR-P06
	it("DELETE soft-deletes a reason used by an order; order keeps it", async () => {
		const r = await create("Dipakai");
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, cancellation_reason_id) VALUES ('cr-o1', 'CR-1', 'cancelled', 1000, ?)",
			)
			.bind(r.id)
			.run();
		const res = await call("admin", "DELETE", `/${r.id}`);
		expect(res.status).toBe(200);
		expect(((await res.json()) as { data: unknown }).data).toEqual({
			id: r.id,
			mode: "soft",
		});
		expect((await list("cashier")).some((x) => x.id === r.id)).toBe(false);
		expect(
			(await list("admin", "?all=1")).find((x) => x.id === r.id)?.isActive,
		).toBe(false);
		const order = await db()
			.prepare(
				"SELECT cancellation_reason_id AS rid FROM orders WHERE id = 'cr-o1'",
			)
			.first<{ rid: number }>();
		expect(order?.rid).toBe(r.id);
		expect(
			JSON.parse((await logs("DELETE", String(r.id)))?.details ?? ""),
		).toMatchObject({
			mode: "soft",
		});
	});

	// PNTC: CANR-N04
	it("DELETE 404 on unknown id", async () => {
		expect((await call("admin", "DELETE", "/99999")).status).toBe(404);
	});
});

describe("POST /orders/:id/cancel validates the reason and notes (#421)", () => {
	let cookie = "";
	let n = 0;
	const cancel = (id: string, body: unknown) =>
		SELF.fetch(`${BASE}/api/v1/orders/${id}/cancel`, {
			method: "POST",
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	const seedOrder = async () => {
		const id = `cv-${++n}`;
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES (?, ?, 1000, 0, 5)",
			)
			.bind(id, id)
			.run();
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total) VALUES (?, ?, 'open', 2000)",
			)
			.bind(id, id)
			.run();
		await db()
			.prepare(
				"INSERT INTO order_items (id, order_id, product_id, product_name, quantity, price_at_sale, subtotal, net_subtotal) VALUES (?, ?, ?, ?, 2, 1000, 2000, 2000)",
			)
			.bind(`${id}-i`, id, id, id)
			.run();
		return id;
	};
	const state = async (id: string) => ({
		order: await db()
			.prepare(
				"SELECT status, cancellation_reason_id AS rid, cancellation_notes AS notes FROM orders WHERE id = ?",
			)
			.bind(id)
			.first(),
		stock: (
			await db()
				.prepare("SELECT stock FROM products WHERE id = ?")
				.bind(id)
				.first<{ stock: number }>()
		)?.stock,
		history: (
			await db()
				.prepare("SELECT count(*) AS c FROM stock_history WHERE product_id = ?")
				.bind(id)
				.first<{ c: number }>()
		)?.c,
	});
	const reason = async (active: boolean) => {
		const name = `cv-reason-${++n}`;
		const r = await db()
			.prepare(
				"INSERT INTO cancellation_reasons (reason, is_active) VALUES (?, ?) RETURNING id",
			)
			.bind(name, active ? 1 : 0)
			.first<{ id: number }>();
		return r?.id ?? 0;
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cookie = await seedAndSignIn("cv-cash", "cashier");
	});

	// PNTC: ORD-P21
	it("active reason and notes -> 200, saved, stock restored, stock_history row", async () => {
		const id = await seedOrder();
		const rid = await reason(true);
		const res = await cancel(id, {
			cancellationReasonId: rid,
			cancellationNotes: "salah pesan",
		});
		expect(res.status).toBe(200);
		expect(await state(id)).toEqual({
			order: { status: "cancelled", rid, notes: "salah pesan" },
			stock: 7,
			history: 1,
		});
	});

	// PNTC: ORD-N27
	it.each([
		["unknown id", () => ({ cancellationReasonId: 99999 })],
		["string id", () => ({ cancellationReasonId: "abc" })],
		["zero id", () => ({ cancellationReasonId: 0 })],
		["fractional id", () => ({ cancellationReasonId: 1.5 })],
		["numeric notes", () => ({ cancellationNotes: 123 })],
		["too long notes", () => ({ cancellationNotes: "x".repeat(501) })],
		["body is not an object", () => "nope"],
	])("%s -> 400, status and stock unchanged", async (_n, body) => {
		const id = await seedOrder();
		expect((await cancel(id, body())).status).toBe(400);
		expect(await state(id)).toEqual({
			order: { status: "open", rid: null, notes: null },
			stock: 5,
			history: 0,
		});
	});

	// PNTC: ORD-N27
	it("inactive reason -> 400, status and stock unchanged", async () => {
		const id = await seedOrder();
		const res = await cancel(id, { cancellationReasonId: await reason(false) });
		expect(res.status).toBe(400);
		expect(await state(id)).toEqual({
			order: { status: "open", rid: null, notes: null },
			stock: 5,
			history: 0,
		});
	});
});
