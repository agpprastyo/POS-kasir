/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

describe("GET /api/v1/reports/tax-summary", () => {
	let adminCookie = "";
	let cashierCookie = "";

	beforeAll(async () => {
		const testEnv = env as TestEnv;
		await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

		await seedUser("u-tax-admin", "admin", {
			email: "tax-admin@example.com",
			name: "Tax Admin",
		});
		await seedUser("u-tax-cashier", "cashier", {
			email: "tax-cashier@example.com",
			name: "Tax Cashier",
		});
		adminCookie = await signInCookie("tax-admin@example.com");
		cashierCookie = await signInCookie("tax-cashier@example.com");

		await testEnv.DB.prepare(
			"INSERT INTO orders (id, order_number, user_id, type, status, gross_total, discount_amount, tax_amount, service_charge_amount, net_total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		)
			.bind(
				"ord-tax-1",
				"ORD-TAX-1",
				"u-tax-admin",
				"dine_in",
				"paid",
				100000,
				10000,
				9900,
				4500,
				104400,
				"2026-11-10T10:00:00.000Z",
			)
			.run();
		await testEnv.DB.prepare(
			"INSERT INTO orders (id, order_number, user_id, type, status, gross_total, discount_amount, tax_amount, service_charge_amount, net_total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		)
			.bind(
				"ord-tax-2",
				"ORD-TAX-2",
				"u-tax-admin",
				"takeaway",
				"paid",
				50000,
				0,
				5500,
				0,
				55500,
				"2026-12-05T10:00:00.000Z",
			)
			.run();
		await testEnv.DB.prepare(
			"INSERT INTO orders (id, order_number, user_id, type, status, gross_total, discount_amount, tax_amount, service_charge_amount, net_total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		)
			.bind(
				"ord-tax-cancelled",
				"ORD-TAX-C",
				"u-tax-admin",
				"takeaway",
				"cancelled",
				20000,
				0,
				2200,
				0,
				22200,
				"2026-12-06T10:00:00.000Z",
			)
			.run();
	});

	it("returns 403 for cashier without report.view", async () => {
		const res = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/tax-summary",
			{ headers: { cookie: cashierCookie } },
		);
		expect(res.status).toBe(403);
	});

	it("aggregates paid orders by month and totals, ignoring cancelled", async () => {
		const res = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/tax-summary?startDate=2026-11-01&endDate=2026-12-31",
			{ headers: { cookie: adminCookie } },
		);
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			data: {
				months: {
					month: string;
					orderCount: number;
					taxAmount: number;
					serviceChargeAmount: number;
					netTotal: number;
				}[];
				totals: {
					orderCount: number;
					taxAmount: number;
					serviceChargeAmount: number;
					netTotal: number;
				};
			};
		};
		expect(body.data.months).toHaveLength(2);
		expect(body.data.months[0]).toMatchObject({
			month: "2026-11",
			orderCount: 1,
			taxAmount: 9900,
			serviceChargeAmount: 4500,
		});
		expect(body.data.months[1]).toMatchObject({
			month: "2026-12",
			orderCount: 1,
			taxAmount: 5500,
			serviceChargeAmount: 0,
		});
		expect(body.data.totals).toMatchObject({
			orderCount: 2,
			taxAmount: 15400,
			serviceChargeAmount: 4500,
			netTotal: 159900,
		});
	});

	it("exports monthly tax summary as CSV when format=csv", async () => {
		const res = await SELF.fetch(
			"http://localhost:8787/api/v1/reports/tax-summary?startDate=2026-11-01&endDate=2026-12-31&format=csv",
			{ headers: { cookie: adminCookie } },
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("text/csv");
		const text = await res.text();
		expect(text).toContain(
			"month,order_count,gross_total,discount_amount,tax_amount,service_charge_amount,net_total",
		);
		expect(text).toContain("2026-11,1,100000,10000,9900,4500,104400");
		expect(text).toContain("2026-12,1,50000,0,5500,0,55500");
	});
});
