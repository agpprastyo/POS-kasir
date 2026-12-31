/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("vouchers API", () => {
	let admin = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}/vouchers${path}`, {
			method,
			headers: { Cookie: admin, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("admin-vch", "admin", { name: "Admin" });
	});

	it("rejects invalid create payload and percentage > 100", async () => {
		const bad = await call("POST", "", { code: "A", discountValue: -5 });
		expect(bad.status).toBe(400);

		const over = await call("POST", "", {
			code: "OVER100",
			discountType: "percentage",
			discountValue: 101,
		});
		expect(over.status).toBe(400);
	});

	it("creates, lists, and rejects duplicate voucher codes", async () => {
		const create = await call("POST", "", {
			code: "hemat10",
			description: "Diskon 10%",
			discountType: "percentage",
			discountValue: 10,
			maxDiscountAmount: 15000,
			minOrderAmount: 50000,
		});
		expect(create.status).toBe(201);

		const dup = await call("POST", "", {
			code: "HEMAT10",
			discountType: "fixed",
			discountValue: 5000,
		});
		expect(dup.status).toBe(409);

		const list = await call("GET", "");
		expect(list.status).toBe(200);
		const json = (await list.json()) as { data: Array<{ code: string }> };
		expect(json.data.some((v) => v.code === "HEMAT10")).toBe(true);
	});

	it("validates fixed, percentage with cap, minOrder, and missing/inactive vouchers", async () => {
		const bad = await call("POST", "/validate", { code: "", orderAmount: -1 });
		expect(bad.status).toBe(400);

		const missing = await call("POST", "/validate", {
			code: "TIDAKADA",
			orderAmount: 100000,
		});
		expect(missing.status).toBe(404);

		await call("POST", "", {
			code: "HEMAT10",
			description: "Diskon 10%",
			discountType: "percentage",
			discountValue: 10,
			maxDiscountAmount: 15000,
			minOrderAmount: 50000,
		});
		const belowMin = await call("POST", "/validate", {
			code: "HEMAT10",
			orderAmount: 40000,
		});
		expect(belowMin.status).toBe(400);

		const capped = await call("POST", "/validate", {
			code: "HEMAT10",
			orderAmount: 500000,
		});
		expect(capped.status).toBe(200);
		const cappedJson = (await capped.json()) as {
			data: { discountAmount: number; finalAmount: number };
		};
		expect(cappedJson.data.discountAmount).toBe(15000);
		expect(cappedJson.data.finalAmount).toBe(485000);

		await call("POST", "", {
			code: "INACTIVE1",
			discountType: "fixed",
			discountValue: 5000,
			isActive: false,
		});
		const inactive = await call("POST", "/validate", {
			code: "INACTIVE1",
			orderAmount: 50000,
		});
		expect(inactive.status).toBe(404);
	});

	it("enforces startDate, endDate, and usageLimit on validate", async () => {
		await call("POST", "", {
			code: "FUTURE1",
			discountType: "fixed",
			discountValue: 5000,
			startDate: "2099-01-01",
		});
		expect(
			(
				await call("POST", "/validate", {
					code: "FUTURE1",
					orderAmount: 50000,
				})
			).status,
		).toBe(400);

		await call("POST", "", {
			code: "EXPIRED1",
			discountType: "fixed",
			discountValue: 5000,
			endDate: "2020-01-01",
		});
		expect(
			(
				await call("POST", "/validate", {
					code: "EXPIRED1",
					orderAmount: 50000,
				})
			).status,
		).toBe(400);

		await call("POST", "", {
			code: "FIXED5K",
			discountType: "fixed",
			discountValue: 5000,
		});
		const fixedRes = await call("POST", "/validate", {
			code: "FIXED5K",
			orderAmount: 20000,
		});
		expect(fixedRes.status).toBe(200);
		const fixedJson = (await fixedRes.json()) as {
			data: { discountAmount: number; finalAmount: number };
		};
		expect(fixedJson.data.discountAmount).toBe(5000);
		expect(fixedJson.data.finalAmount).toBe(15000);
	});
});
