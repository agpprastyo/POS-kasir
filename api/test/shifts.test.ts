/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { cashTransaction, shift as shiftRow } from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

async function seedUser(id: string, role: "cashier" | "manager") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), 1, ?, ?)",
		)
		.bind(id, role, `${id}@example.com`, role, role, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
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
		mgr = await seedUser("mgr-sh", "manager");
	});

	it("shift without sales: expected = starting cash, difference reads ending - expected", async () => {
		const start = (await (
			await call("/shifts/start", mgr, { startingCash: 100000 })
		).json()) as { data: { id: string } };
		const end = await call("/shifts/end", mgr, { endingCash: 99000 });
		expect(end.status).toBe(200);
		expect(await expected(start.data.id)).toBe(100000);
		const rep = (await (
			await SELF.fetch(
				`${API}/reports/shift-summary?startDate=2000-01-01&endDate=2100-01-01`,
				{ headers: { Cookie: mgr } },
			)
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
			await SELF.fetch(
				`${API}/reports/shift-summary?startDate=2000-01-01&endDate=2100-01-01`,
				{ headers: { Cookie: mgr } },
			)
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
