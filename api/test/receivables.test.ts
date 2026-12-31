/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("receivables API", () => {
	let admin = "";
	const call = (method: string, path: string, body?: unknown) =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: { Cookie: admin, "Content-Type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		});

	async function createCustomer(name: string): Promise<string> {
		const res = await call("POST", "/customers", { name });
		expect(res.status).toBe(201);
		const json = (await res.json()) as { data: { id: string } };
		return json.data.id;
	}

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("admin-rcv", "admin", { name: "Admin" });
	});

	it("validates create payload and missing customer", async () => {
		expect(
			(await call("POST", "/receivables", { customerId: "", totalAmount: -1 }))
				.status,
		).toBe(400);
		expect(
			(
				await call("POST", "/receivables", {
					customerId: "no-such-customer",
					totalAmount: 10000,
				})
			).status,
		).toBe(404);
	});

	it("creates, lists with filters, and records partial/final payments", async () => {
		const customerId = await createCustomer("Budi");
		const createRes = await call("POST", "/receivables", {
			customerId,
			totalAmount: 100000,
			note: "Tempo",
		});
		expect(createRes.status).toBe(201);
		const created = (await createRes.json()) as {
			data: { id: string; status: string; remainingAmount: number };
		};
		expect(created.data.status).toBe("unpaid");
		expect(created.data.remainingAmount).toBe(100000);

		const id = created.data.id;

		// List unfiltered and filtered
		expect((await call("GET", "/receivables")).status).toBe(200);
		const filteredRes = await call(
			"GET",
			`/receivables?status=unpaid&customerId=${customerId}`,
		);
		expect(filteredRes.status).toBe(200);
		const filtered = (await filteredRes.json()) as {
			data: Array<{ id: string }>;
		};
		expect(filtered.data.some((r) => r.id === id)).toBe(true);

		// Invalid and missing payments
		expect(
			(await call("POST", `/receivables/${id}/payments`, { amount: 0 })).status,
		).toBe(400);
		expect(
			(
				await call("POST", "/receivables/no-such-id/payments", {
					amount: 1000,
				})
			).status,
		).toBe(404);
		expect(
			(await call("POST", `/receivables/${id}/payments`, { amount: 120000 }))
				.status,
		).toBe(400);

		// Partial payment
		const partRes = await call("POST", `/receivables/${id}/payments`, {
			amount: 40000,
			paymentMethod: "cash",
		});
		expect(partRes.status).toBe(201);
		const part = (await partRes.json()) as {
			data: { status: string; remainingAmount: number };
		};
		expect(part.data.status).toBe("partial");
		expect(part.data.remainingAmount).toBe(60000);

		// Final payment
		const finalRes = await call("POST", `/receivables/${id}/payments`, {
			amount: 60000,
			paymentMethod: "transfer",
		});
		expect(finalRes.status).toBe(201);
		const final = (await finalRes.json()) as {
			data: { status: string; remainingAmount: number };
		};
		expect(final.data.status).toBe("paid");
		expect(final.data.remainingAmount).toBe(0);

		// Already paid
		expect(
			(await call("POST", `/receivables/${id}/payments`, { amount: 1000 }))
				.status,
		).toBe(400);
	});

	it("buckets receivables into all aging intervals", async () => {
		const customerId = await createCustomer("Siti");
		const isoDaysAgo = (days: number) =>
			new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

		await call("POST", "/receivables", {
			customerId,
			totalAmount: 1000,
			dueDate: isoDaysAgo(-5),
		});
		await call("POST", "/receivables", {
			customerId,
			totalAmount: 2000,
			dueDate: isoDaysAgo(10),
		});
		await call("POST", "/receivables", {
			customerId,
			totalAmount: 3000,
			dueDate: isoDaysAgo(45),
		});
		await call("POST", "/receivables", {
			customerId,
			totalAmount: 4000,
			dueDate: isoDaysAgo(75),
		});
		await call("POST", "/receivables", {
			customerId,
			totalAmount: 5000,
			dueDate: isoDaysAgo(120),
		});

		const agingRes = await call("GET", "/receivables/aging");
		expect(agingRes.status).toBe(200);
		const aging = (await agingRes.json()) as {
			data: {
				current: number;
				days_1_30: number;
				days_31_60: number;
				days_61_90: number;
				days_over_90: number;
				totalRemaining: number;
			};
		};
		expect(aging.data.current).toBe(1000);
		expect(aging.data.days_1_30).toBe(2000);
		expect(aging.data.days_31_60).toBe(3000);
		expect(aging.data.days_61_90).toBe(4000);
		expect(aging.data.days_over_90).toBe(5000);
		expect(aging.data.totalRemaining).toBe(15000);
	});
});
