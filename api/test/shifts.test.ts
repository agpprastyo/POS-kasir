/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { cashTransaction, shift as shiftRow } from "@pos-kasir/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { closeStaleShifts } from "../src/cron";
import { createDb, schema } from "../src/db";
import { isOpenShiftConflict } from "../src/routes/shifts";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

// shifts start "now"; keep the range under the 366-day report cap (#415)
const day = (d: number) =>
	new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const AROUND_NOW = `startDate=${day(-1)}&endDate=${day(1)}`;

describe("POST /shifts/end sets expected_cash", () => {
	let mgr = "";
	const call = (path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method: "POST",
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify(body ?? {}),
		});
	const order = (
		id: string,
		shift: string,
		status: string,
		pm: number | null,
		net: number,
	) =>
		db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, payment_method_id, shift_id) VALUES (?, ?, ?, ?, ?, ?)",
			)
			.bind(id, `N-${id}`, status, net, pm, shift)
			.run();
	const expected = async (shiftId: string) =>
		(
			await db()
				.prepare("SELECT expected_cash AS e FROM shifts WHERE id = ?")
				.bind(shiftId)
				.first<{ e: number | null }>()
		)?.e;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT INTO payment_methods (id, name) VALUES (1, 'Tunai'), (2, 'QRIS')",
			)
			.run();
		mgr = await seedAndSignIn("mgr-sh", "manager");
	});

	it("shift without sales: expected = starting cash, difference reads ending - expected", async () => {
		const start = (await (
			await call("/shifts/start", mgr, { startingCash: 100000 })
		).json()) as { data: { id: string } };
		const end = await call("/shifts/end", mgr, { endingCash: 99000 });
		expect(end.status).toBe(200);
		expect(await expected(start.data.id)).toBe(100000);
		const rep = (await (
			await SELF.fetch(`${API}/reports/shift-summary?${AROUND_NOW}`, {
				headers: { Cookie: mgr },
			})
		).json()) as {
			data: Array<{
				shiftId: string;
				expectedCash: number;
				cashDifference: number;
			}>;
		};
		expect(rep.data.find((r) => r.shiftId === start.data.id)).toMatchObject({
			expectedCash: 100000,
			cashDifference: -1000,
		});
	});

	it("counts only paid cash orders of the shift, plus cash in/out", async () => {
		const start = (await (
			await call("/shifts/start", mgr, { startingCash: 50000 })
		).json()) as { data: { id: string } };
		const sid = start.data.id;
		await order("c1", sid, "paid", 1, 20000);
		await order("c2", sid, "paid", 1, 5000);
		await order("q1", sid, "paid", 2, 99000); // non-cash: ignored
		await order("c3", sid, "cancelled", 1, 7000); // not paid: ignored
		await order("c4", sid, "paid", null, 3000); // no method: ignored
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, status) VALUES ('other', 'mgr-sh', 'closed')",
			)
			.run();
		await order("c5", "other", "paid", 1, 11000); // other shift: ignored
		expect(
			(
				await call("/shifts/cash-transaction", mgr, {
					shiftId: sid,
					amount: 4000,
					type: "out",
					category: "supplies",
				})
			).status,
		).toBe(201);
		expect(
			(
				await call("/shifts/cash-transaction", mgr, {
					shiftId: sid,
					amount: 1000,
					type: "in",
					category: "float",
				})
			).status,
		).toBe(201);
		expect((await call("/shifts/end", mgr, { endingCash: 72000 })).status).toBe(
			200,
		);
		// 50000 + 25000 - 4000 + 1000
		expect(await expected(sid)).toBe(72000);
	});

	it("SHF-P03 start 100000 + cash sale 7000, end 107000: expectedCash 107000, cashDifference 0", async () => {
		const start = await call("/shifts/start", mgr, {
			startingCash: 100000,
		});
		expect(start.status).toBe(201);
		const sid = ((await start.json()) as { data: { id: string } }).data.id;
		await order("p3", sid, "paid", 1, 7000);
		const end = await call("/shifts/end", mgr, {
			endingCash: 107000,
		});
		expect(end.status).toBe(200);
		expect(
			((await end.json()) as { data: { startingCash: number } }).data,
		).toMatchObject({ startingCash: 100000, endingCash: 107000 });
		const rep = (await (
			await SELF.fetch(`${API}/reports/shift-summary?${AROUND_NOW}`, {
				headers: { Cookie: mgr },
			})
		).json()) as {
			data: Array<{ shiftId: string }>;
		};
		expect(rep.data.find((r) => r.shiftId === sid)).toMatchObject({
			startingCash: 100000,
			endingCash: 107000,
			expectedCash: 107000,
			cashDifference: 0,
		});
	});

	it("SHF-N02 snake_case or malformed body is rejected 400 and stores nothing", async () => {
		const open = async () =>
			(
				await db()
					.prepare("SELECT count(*) AS n FROM shifts WHERE status = 'open'")
					.first<{ n: number }>()
			)?.n;
		expect(
			(await call("/shifts/start", mgr, { start_cash: 100000 })).status,
		).toBe(400);
		expect(
			(await call("/shifts/start", mgr, { startingCash: "100000" })).status,
		).toBe(400);
		// #285: `password` no longer part of the body
		expect(
			(await call("/shifts/start", mgr, { startingCash: 1, password: "x" }))
				.status,
		).toBe(400);
		expect(await open()).toBe(0);

		const start = await call("/shifts/start", mgr, { startingCash: 1000 });
		expect(start.status).toBe(201);
		expect(
			(await call("/shifts/end", mgr, { actual_cash_end: 5000 })).status,
		).toBe(400);
		expect((await call("/shifts/end", mgr, { endingCash: -1 })).status).toBe(
			400,
		);
		// #288: `password` is not part of the end body either
		expect(
			(await call("/shifts/end", mgr, { endingCash: 1000, password: "x" }))
				.status,
		).toBe(400);
		expect(await open()).toBe(1);
		expect((await call("/shifts/end", mgr, { endingCash: 1000 })).status).toBe(
			200,
		);
	});

	it("responses match the shared shift and cashTransaction schemas", async () => {
		const start = await call("/shifts/start", mgr, { startingCash: 1000 });
		expect(start.status).toBe(201);
		const started = shiftRow.parse(
			((await start.json()) as { data: unknown }).data,
		);
		expect(started).toMatchObject({ status: "open", startingCash: 1000 });
		const cur = await SELF.fetch(`${API}/shifts/current`, {
			headers: { Cookie: mgr },
		});
		expect(
			shiftRow.parse(((await cur.json()) as { data: unknown }).data).id,
		).toBe(started.id);
		const tx = await call("/shifts/cash-transaction", mgr, {
			shiftId: started.id,
			amount: 500,
			type: "in",
			category: "float",
			description: "kembalian",
		});
		expect(tx.status).toBe(201);
		expect(
			cashTransaction.parse(((await tx.json()) as { data: unknown }).data),
		).toMatchObject({
			shiftId: started.id,
			amount: 500,
			description: "kembalian",
		});
		const end = await call("/shifts/end", mgr, { endingCash: 1500 });
		expect(end.status).toBe(200);
		expect(
			shiftRow.parse(((await end.json()) as { data: unknown }).data),
		).toMatchObject({
			status: "closed",
			expectedCash: 1500,
			endingCash: 1500,
		});
	});

	it("cash-transaction: invalid body is rejected 400 and stores nothing", async () => {
		const start = await call("/shifts/start", mgr, { startingCash: 0 });
		const id = ((await start.json()) as { data: { id: string } }).data.id;
		const count = async () =>
			(
				await db()
					.prepare(
						"SELECT count(*) AS n FROM cash_transactions WHERE shift_id = ?",
					)
					.bind(id)
					.first<{ n: number }>()
			)?.n;
		const ok = { shiftId: id, amount: 100, type: "out", category: "x" };
		for (const bad of [
			null,
			{},
			{ ...ok, shiftId: "" },
			{ ...ok, amount: 0 },
			{ ...ok, amount: -5 },
			{ ...ok, amount: 1.5 },
			{ ...ok, amount: "100" },
			{ ...ok, type: "move" },
			{ ...ok, category: "" },
		])
			expect((await call("/shifts/cash-transaction", mgr, bad)).status).toBe(
				400,
			);
		expect(await count()).toBe(0);
		expect((await call("/shifts/cash-transaction", mgr, ok)).status).toBe(201);
		expect(await count()).toBe(1);
		await call("/shifts/end", mgr, { endingCash: 0 });
	});
});

describe("shift guards (#424)", () => {
	let a = "";
	let b = "";
	const call = (path: string, cookie: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method: "POST",
			headers: { Cookie: cookie, "Content-Type": "application/json" },
			body: JSON.stringify(body ?? {}),
		});
	const open = (userId: string) =>
		db()
			.prepare(
				"SELECT count(*) AS n FROM shifts WHERE user_id = ? AND status = 'open'",
			)
			.bind(userId)
			.first<{ n: number }>();
	const startShift = async (cookie: string) =>
		(
			(await (
				await call("/shifts/start", cookie, { startingCash: 1000 })
			).json()) as { data: { id: string } }
		).data.id;
	const txCount = async () =>
		(
			await db()
				.prepare("SELECT count(*) AS n FROM cash_transactions")
				.first<{ n: number }>()
		)?.n;

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		a = await seedAndSignIn("cash-n1-a", "cashier");
		b = await seedAndSignIn("cash-n1-b", "cashier");
	});

	it("SHF-N01 second start while a shift is open is rejected 400 and leaves exactly one open row", async () => {
		const first = await call("/shifts/start", a, { startingCash: 1000 });
		expect(first.status).toBe(201);
		const second = await call("/shifts/start", a, { startingCash: 2000 });
		expect(second.status).toBe(400);
		expect(((await second.json()) as { message: string }).message).toBe(
			"You already have an open shift",
		);
		expect((await open("cash-n1-a"))?.n).toBe(1);
		await call("/shifts/end", a, {});
	});

	it("SHF-N09 parallel starts for one user: exactly one 201, the rest 400, one open row", async () => {
		const res = await Promise.all(
			Array.from({ length: 4 }, () =>
				call("/shifts/start", b, { startingCash: 1000 }),
			),
		);
		expect(res.map((r) => r.status).sort()).toEqual([201, 400, 400, 400]);
		expect((await open("cash-n1-b"))?.n).toBe(1);
		await call("/shifts/end", b, {});
	});

	it("SHF-N09 DB rejects a second open shift for a user; the unique violation is what the route maps to 400", async () => {
		const orm = createDb(db());
		const row = (id: string, status: "open" | "closed") => ({
			id,
			userId: "cash-n1-a",
			status,
		});
		await orm.insert(schema.shifts).values(row("n9-open", "open"));
		const err = await orm
			.insert(schema.shifts)
			.values(row("n9-dup", "open"))
			.then(
				() => null,
				(e: unknown) => e,
			);
		expect(err).not.toBeNull();
		expect(isOpenShiftConflict(err)).toBe(true);
		expect(
			isOpenShiftConflict(new Error("FOREIGN KEY constraint failed")),
		).toBe(false);
		// closed rows are not limited
		await orm.insert(schema.shifts).values(row("n9-c1", "closed"));
		await orm.insert(schema.shifts).values(row("n9-c2", "closed"));
		expect((await open("cash-n1-a"))?.n).toBe(1);
		await call("/shifts/end", a, {});
	});

	it("SHF-N08 cash-transaction on another user's, a closed or an unknown shift is 404 and stores nothing", async () => {
		const mine = await startShift(a);
		const theirs = await startShift(b);
		await call("/shifts/end", a, {});
		const before = await txCount();
		const tx = { amount: 100, type: "out", category: "x" };
		for (const shiftId of [theirs, mine, "no-such-shift"]) {
			const res = await call("/shifts/cash-transaction", a, { ...tx, shiftId });
			expect(res.status).toBe(404);
		}
		expect(await txCount()).toBe(before);
		await call("/shifts/end", b, {});
	});
});

describe("POST /orders attaches the session user's own open shift (#414)", () => {
	let a = "";
	let b = "";
	let mgr429 = "";
	const call = (path: string, cookie: string, body?: unknown, key?: string) =>
		SELF.fetch(`${API}${path}`, {
			method: "POST",
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
				...(key ? { "Idempotency-Key": key } : {}),
			},
			body: JSON.stringify(body ?? {}),
		});
	// Returns the new order id after marking it a paid cash sale of 10000.
	const cashOrder = async (cookie: string, key: string) => {
		const res = await call(
			"/orders",
			cookie,
			{ items: [{ productId: "p414", quantity: 1 }] },
			key,
		);
		expect(res.status).toBe(201);
		const id = ((await res.json()) as { data: { id: string } }).data.id;
		await db()
			.prepare(
				"UPDATE orders SET status = 'paid', payment_method_id = 1 WHERE id = ?",
			)
			.bind(id)
			.run();
		return id;
	};
	const shiftOf = async (orderId: string) =>
		(
			await db()
				.prepare("SELECT shift_id AS s FROM orders WHERE id = ?")
				.bind(orderId)
				.first<{ s: string | null }>()
		)?.s;
	const start = async (cookie: string) =>
		(
			(await (
				await call("/shifts/start", cookie, { startingCash: 1000 })
			).json()) as {
				data: { id: string };
			}
		).data.id;
	const end = async (cookie: string, shiftId: string) => {
		expect((await call("/shifts/end", cookie, {})).status).toBe(200);
		return (
			await db()
				.prepare("SELECT expected_cash AS e FROM shifts WHERE id = ?")
				.bind(shiftId)
				.first<{ e: number }>()
		)?.e;
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			)
			.run();
		await seedProduct("p414", {
			name: "Kopi",
			price: 10000,
			costPrice: 4000,
			stock: 100,
		});
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (2, 'QRIS')",
			)
			.run();
		a = await seedAndSignIn("cash-a", "cashier");
		b = await seedAndSignIn("cash-b", "cashier");
		mgr429 = await seedAndSignIn("mgr-429", "manager");
	});

	it("SHF-P05 both cashiers have open shifts: B's cash order counts only in B's expected_cash", async () => {
		const sa = await start(a);
		const sb = await start(b);
		const oa = await cashOrder(a, "k414-a1");
		const ob = await cashOrder(b, "k414-b1");
		expect(await shiftOf(oa)).toBe(sa);
		expect(await shiftOf(ob)).toBe(sb);
		expect(await end(a, sa)).toBe(1000 + 10000);
		expect(await end(b, sb)).toBe(1000 + 10000);
	});

	it("SHF-N03 only A has a shift: B's order has shift_id NULL and A's expected_cash is unchanged", async () => {
		const sa = await start(a);
		const ob = await cashOrder(b, "k414-b2");
		expect(await shiftOf(ob)).toBeNull();
		expect(await end(a, sa)).toBe(1000);
		// Idempotency-Key replay returns the stored response; B's order stays shift-less.
		const again = await call(
			"/orders",
			b,
			{ items: [{ productId: "p414", quantity: 1 }] },
			"k414-b2",
		);
		expect(again.status).toBe(201);
		expect(await shiftOf(ob)).toBeNull();
	});

	// Creates an open order (no payment yet); returns its id.
	const openOrder = async (cookie: string, key: string) => {
		const res = await call(
			"/orders",
			cookie,
			{ items: [{ productId: "p414", quantity: 1 }] },
			key,
		);
		expect(res.status).toBe(201);
		return ((await res.json()) as { data: { id: string } }).data.id;
	};
	const payCash = async (cookie: string, orderId: string, key: string) =>
		expect(
			(
				await call(
					`/orders/${orderId}/pay/manual`,
					cookie,
					{ paymentMethodId: 1 },
					key,
				)
			).status,
		).toBe(200);

	const summaryOf = async (shiftId: string) =>
		(
			(await (
				await SELF.fetch(`${API}/reports/shift-summary?${AROUND_NOW}`, {
					headers: { Cookie: mgr429 },
				})
			).json()) as {
				data: Array<{ shiftId: string; [k: string]: unknown }>;
			}
		).data.find((r) => r.shiftId === shiftId);
	// Fires the signed Midtrans settlement for an order (no payer session).
	const midtransSettle = async (orderId: string) => {
		const row = await db()
			.prepare("SELECT order_number AS n FROM orders WHERE id = ?")
			.bind(orderId)
			.first<{ n: string }>();
		const sig = [
			...new Uint8Array(
				await crypto.subtle.digest(
					"SHA-512",
					new TextEncoder().encode(`${row?.n}20010000.00test-midtrans-key`),
				),
			),
		]
			.map((x) => x.toString(16).padStart(2, "0"))
			.join("");
		const res = await SELF.fetch(`${API}/orders/midtrans-notification`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				order_id: row?.n,
				status_code: "200",
				gross_amount: "10000.00",
				signature_key: sig,
				transaction_status: "settlement",
			}),
		});
		expect(res.status).toBe(200);
	};

	it("SHF-P06 order created before the shift, paid cash during it: counted in expected_cash", async () => {
		const o = await openOrder(b, "k429-b1");
		expect(await shiftOf(o)).toBeNull();
		const sb = await start(b);
		await payCash(b, o, "k429-b1-pay");
		expect(await shiftOf(o)).toBe(sb);
		expect(await end(b, sb)).toBe(1000 + 10000);
	});

	it("SHF-N04 order paid after its shift closed: closed shift expected_cash unchanged, cash joins the payer's open shift", async () => {
		const s1 = await start(a);
		const o = await openOrder(a, "k429-a1");
		expect(await shiftOf(o)).toBe(s1);
		expect(await end(a, s1)).toBe(1000);
		// no open shift for the payer: the closed shift must not take the cash
		const o2 = await openOrder(b, "k429-b2");
		const sb = await start(b);
		await payCash(b, o2, "k429-b2-pay");
		expect(await end(b, sb)).toBe(1000 + 10000);
		const s2 = await start(a);
		await payCash(a, o, "k429-a1-pay");
		expect(await shiftOf(o)).toBe(s2);
		expect(await end(a, s2)).toBe(1000 + 10000);
		expect(
			(
				await db()
					.prepare("SELECT expected_cash AS e FROM shifts WHERE id = ?")
					.bind(s1)
					.first<{ e: number }>()
			)?.e,
		).toBe(1000);
		// closed shift 1: no order joined it after close
		expect(await summaryOf(s1)).toMatchObject({
			expectedCash: 1000,
			orderCount: 0,
			totalSales: 0,
		});
		expect(await summaryOf(s2)).toMatchObject({
			orderCount: 1,
			totalSales: 10000,
		});
	});

	it("SHF-N04 paid after close with no open shift for the payer: cash is rejected 409 SHIFT_REQUIRED, closed shift untouched (#489)", async () => {
		const s1 = await start(a);
		const o = await openOrder(a, "k429-a2");
		expect(await end(a, s1)).toBe(1000);
		const res = await call(
			`/orders/${o}/pay/manual`,
			a,
			{ paymentMethodId: 1 },
			"k429-a2-pay",
		);
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			success: false,
			details: { code: "SHIFT_REQUIRED" },
		});
		expect(await shiftOf(o)).toBe(s1);
		expect(await summaryOf(s1)).toMatchObject({ orderCount: 0 });
	});

	const orderRow = (id: string) =>
		db()
			.prepare(
				"SELECT status, payment_method_id AS m, shift_id AS s FROM orders WHERE id = ?",
			)
			.bind(id)
			.first<{ status: string; m: number | null; s: string | null }>();

	const stockOf = async () =>
		(
			await db()
				.prepare("SELECT stock FROM products WHERE id = 'p414'")
				.first<{ stock: number }>()
		)?.stock;

	it("SHF-N10 cash without any open shift: 409 SHIFT_REQUIRED for every role, order stays open and stock unchanged; the same key retries fine after opening a shift", async () => {
		const o = await openOrder(b, "k489-b1");
		const stockBefore = await stockOf();
		for (const [who, key] of [
			[b, "k489-b1-pay"],
			[mgr429, "k489-b1-mgr"],
		] as const) {
			const res = await call(
				`/orders/${o}/pay/manual`,
				who,
				{ paymentMethodId: 1 },
				key,
			);
			expect(res.status).toBe(409);
			expect(await res.json()).toMatchObject({
				details: { code: "SHIFT_REQUIRED" },
			});
		}
		expect(await orderRow(o)).toEqual({ status: "open", m: null, s: null });
		expect(await stockOf()).toBe(stockBefore);
		const sb = await start(b);
		await payCash(b, o, "k489-b1-pay");
		expect(await shiftOf(o)).toBe(sb);
		expect(await end(b, sb)).toBe(1000 + 10000);
	});

	it("SHF-N10 non-cash (QRIS) without an open shift is still accepted", async () => {
		const o = await openOrder(b, "k489-b2");
		const res = await call(
			`/orders/${o}/pay/manual`,
			b,
			{ paymentMethodId: 2 },
			"k489-b2-pay",
		);
		expect(res.status).toBe(200);
		expect(await orderRow(o)).toEqual({ status: "paid", m: 2, s: null });
	});

	it("SHF-P10 B without a shift pays cash for A's order while A's creation shift is open: allowed, lands in A's drawer", async () => {
		const sa = await start(a);
		const o = await openOrder(a, "k489-a1");
		await payCash(b, o, "k489-a1-pay");
		expect(await shiftOf(o)).toBe(sa);
		expect(await end(a, sa)).toBe(1000 + 10000);
	});

	it("SHF-N10 offline-synced order (clientOrderId) paid cash with no open shift: pay 409, order kept open and replayable, pays after a shift is opened", async () => {
		const sa = await start(a);
		const body = {
			items: [{ productId: "p414", quantity: 1 }],
			clientOrderId: "off-489-1",
			clientCreatedAt: new Date(Date.now() - 3600_000).toISOString(),
		};
		const created = await call("/orders", a, body, "k489-off-1");
		expect(created.status).toBe(201);
		const id = ((await created.json()) as { data: { id: string } }).data.id;
		// shift closed from elsewhere before the outbox synced
		expect(await end(a, sa)).toBe(1000);
		const res = await call(
			`/orders/${id}/pay/manual`,
			a,
			{ paymentMethodId: 1 },
			"k489-off-1-pay",
		);
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			details: { code: "SHIFT_REQUIRED" },
		});
		// a later sync run resends the same clientOrderId: same order, no duplicate
		const replay = await call("/orders", a, body, "k489-off-1b");
		expect(replay.status).toBe(200);
		expect(((await replay.json()) as { data: { id: string } }).data.id).toBe(
			id,
		);
		const s2 = await start(a);
		await payCash(a, id, "k489-off-1-pay2");
		expect(await shiftOf(id)).toBe(s2);
	});

	it("SHF-P07 cron auto-close stores expected_cash", async () => {
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, status, starting_cash, start_time) VALUES ('stale429', 'cash-a', 'open', 2000, '2000-01-01 00:00:00')",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, payment_method_id, shift_id) VALUES ('o-stale429', 'N-stale429', 'paid', 5000, 1, 'stale429')",
			)
			.run();
		await closeStaleShifts(env as Env);
		expect(
			await db()
				.prepare(
					"SELECT status, expected_cash AS e, ending_cash AS n FROM shifts WHERE id = 'stale429'",
				)
				.first(),
		).toEqual({ status: "closed", e: 7000, n: null });
	});

	it("SHF-P08 order of A's open shift paid by B who has an open shift: lands in B's shift, A's expected_cash unchanged", async () => {
		const sa = await start(a);
		const sb = await start(b);
		const o = await openOrder(a, "k429-a3");
		expect(await shiftOf(o)).toBe(sa);
		await payCash(b, o, "k429-a3-pay");
		expect(await shiftOf(o)).toBe(sb);
		expect(await end(a, sa)).toBe(1000);
		expect(await end(b, sb)).toBe(1000 + 10000);
	});

	it("SHF-P09 Midtrans webhook keeps the creation shift while it is open", async () => {
		const sa = await start(a);
		const o = await openOrder(a, "k429-a4");
		await midtransSettle(o);
		expect(await shiftOf(o)).toBe(sa);
		// webhook sets no payment method: never counted as cash
		expect(await end(a, sa)).toBe(1000);
	});

	it("SHF-N05 Midtrans webhook after the creation shift closed: shift_id NULL, closed shift untouched", async () => {
		const s1 = await start(a);
		const o = await openOrder(a, "k429-a5");
		expect(await end(a, s1)).toBe(1000);
		await midtransSettle(o);
		expect(await shiftOf(o)).toBeNull();
		expect(await summaryOf(s1)).toMatchObject({ orderCount: 0 });
	});

	it("SHF-N06 non-cash (QRIS) order paid in the shift is not counted in expected_cash", async () => {
		const sa = await start(a);
		const o = await openOrder(a, "k429-a6");
		expect(
			(
				await call(
					`/orders/${o}/pay/manual`,
					a,
					{ paymentMethodId: 2 },
					"k429-a6-pay",
				)
			).status,
		).toBe(200);
		expect(await shiftOf(o)).toBe(sa);
		expect(await end(a, sa)).toBe(1000);
	});

	it("SHF-N07 ending a shift twice: the second end is rejected, a closed shift's expected_cash never changes", async () => {
		const sa = await start(a);
		expect(await end(a, sa)).toBe(1000);
		const again = await call("/shifts/end", a, {});
		expect(again.status).toBeGreaterThanOrEqual(400);
		expect(again.status).toBeLessThan(500);
		// concurrent double end: exactly one close wins
		const sb = await start(a);
		const rs = await Promise.all(
			Array.from({ length: 5 }, () => call("/shifts/end", a, {})),
		);
		expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
		expect(
			(
				await db()
					.prepare("SELECT expected_cash AS e FROM shifts WHERE id IN (?, ?)")
					.bind(sa, sb)
					.all<{ e: number }>()
			).results.map((r) => r.e),
		).toEqual([1000, 1000]);
	});
});
