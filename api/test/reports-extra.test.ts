/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787/api/v1/reports";

describe("reports extras: employees, forecast, margin, export", () => {
	let admin = "";
	let cashier = "";
	const get = (path: string, cookie = admin) =>
		SELF.fetch(`${BASE}${path}`, { headers: { Cookie: cookie } });

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("adm-rx", "admin", { name: "Adm" });
		cashier = await seedAndSignIn("csh-rx", "cashier", { name: "Csh" });
		await seedProduct("p-rx1", {
			name: "Murah",
			price: 1000,
			costPrice: 950,
			stock: 5,
		});
		await seedProduct("p-rx2", {
			name: "Mahal",
			price: 2000,
			costPrice: 500,
			stock: 1,
		});
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, start_time, end_time, status) VALUES ('sh-rx', 'csh-rx', '2026-04-12 02:00:00', '2026-04-12 10:00:00', 'closed')",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total, shift_id, created_at) VALUES ('o-rx', 'N-rx', 'paid', 50000, 'sh-rx', '2026-04-12T03:00:00.000Z')",
			)
			.run();
		await db()
			.prepare(
				"INSERT INTO expenses (id, date, category, amount, note, user_id) VALUES ('e-rx', '2026-04-12', 'Listrik', 1000, NULL, 'adm-rx')",
			)
			.run();
	});

	it("employees rejects bad query", async () => {
		expect((await get("/employees?commissionRate=abc")).status).toBe(400);
	});

	it("employees aggregates shift sales with commission and target", async () => {
		const res = await get(
			"/employees?startDate=2026-04-12&endDate=2026-04-12&commissionRate=10&salesTarget=100000",
		);
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as {
			data: Array<{
				userId: string;
				shiftCount: number;
				orderCount: number;
				totalSales: number;
				commission: number;
				totalMinutes: number;
			}>;
		};
		const row = data.find((r) => r.userId === "csh-rx");
		expect(row).toMatchObject({
			shiftCount: 1,
			orderCount: 1,
			totalSales: 50000,
			commission: 5000,
			totalMinutes: 480,
		});
	});

	it("stock-forecast validates and returns rows", async () => {
		expect((await get("/stock-forecast?windowDays=0")).status).toBe(400);
		const res = await get("/stock-forecast?windowDays=30&targetDays=7");
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as { data: unknown[] };
		expect(data.length).toBeGreaterThanOrEqual(2);
	});

	it("margin-analysis validates and sorts by margin ascending", async () => {
		expect((await get("/margin-analysis?minMarginPercent=abc")).status).toBe(
			400,
		);
		const res = await get("/margin-analysis");
		expect(res.status).toBe(200);
		const { data } = (await res.json()) as {
			data: Array<{ name: string; marginPercent: number }>;
		};
		const names = data.map((r) => r.name);
		expect(names.indexOf("Murah")).toBeLessThan(names.indexOf("Mahal"));
	});

	it("export forbidden for cashier", async () => {
		expect((await get("/export", cashier)).status).toBe(403);
	});

	it("export orders csv respects date window", async () => {
		const inRange = await get(
			"/export?startDate=2026-04-12&endDate=2026-04-12",
		);
		expect(inRange.status).toBe(200);
		expect(inRange.headers.get("content-disposition")).toContain(
			"orders-report.csv",
		);
		expect(await inRange.text()).toContain("N-rx");
		const outRange = await get(
			"/export?startDate=2026-05-01&endDate=2026-05-02",
		);
		expect(await outRange.text()).not.toContain("N-rx");
	});

	it("export expenses csv respects date window", async () => {
		const res = await get(
			"/export?type=expenses&startDate=2026-04-01&endDate=2026-04-30",
		);
		expect(res.headers.get("content-disposition")).toContain(
			"expenses-report.csv",
		);
		expect(await res.text()).toContain("Listrik");
		const none = await get("/export?type=expenses&startDate=2026-06-01");
		expect(await none.text()).not.toContain("Listrik");
	});
});
