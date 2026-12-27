/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("configurable payment methods (#225)", () => {
	let admin = "";
	let cashier = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("pm-admin", "admin");
		cashier = await seedAndSignIn("pm-cashier", "cashier");
		await SELF.fetch(`${API}/shifts/start`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: cashier,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ openingCash: 100000 }),
		});
		await seedProduct("pm-p1", {
			name: "Teh Tarik",
			price: 12000,
			costPrice: 5000,
			stock: 20,
		});
	});

	// PNTC: PM-P01
	it("PM-P01 admin creates, orders, updates, and toggles payment methods", async () => {
		const create = await SELF.fetch(`${API}/payment-methods`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: admin,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				name: "QRIS Toko",
				type: "qris",
				sortOrder: 5,
				config: { instructions: "Scan QRIS di meja kasir" },
			}),
		});
		expect(create.status).toBe(201);
		const created = (
			(await create.json()) as {
				data: {
					id: number;
					name: string;
					type: string;
					isActive: boolean;
					sortOrder: number;
					config: string | null;
				};
			}
		).data;
		expect(created.name).toBe("QRIS Toko");
		expect(created.type).toBe("qris");
		expect(created.isActive).toBe(true);
		expect(created.sortOrder).toBe(5);
		expect(JSON.parse(created.config ?? "{}")).toEqual({
			instructions: "Scan QRIS di meja kasir",
		});

		const toggleOff = await SELF.fetch(`${API}/payment-methods/${created.id}`, {
			method: "PUT",
			headers: {
				"Content-Type": "application/json",
				Cookie: admin,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ isActive: false }),
		});
		expect(toggleOff.status).toBe(200);

		const activeList = (await (
			await SELF.fetch(`${API}/payment-methods`, {
				headers: { Cookie: cashier },
			})
		).json()) as { data: Array<{ id: number }> };
		expect(activeList.data.some((m) => m.id === created.id)).toBe(false);

		const allList = (await (
			await SELF.fetch(`${API}/payment-methods?includeInactive=true`, {
				headers: { Cookie: admin },
			})
		).json()) as { data: Array<{ id: number; isActive: boolean }> };
		expect(allList.data.find((m) => m.id === created.id)?.isActive).toBe(false);
	});

	// PNTC: PM-N01
	it("PM-N01 cashier cannot manage payment methods or list inactive ones", async () => {
		const post = await SELF.fetch(`${API}/payment-methods`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: cashier,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ name: "Unauthorized", type: "manual" }),
		});
		expect(post.status).toBe(403);

		const includeInactive = await SELF.fetch(
			`${API}/payment-methods?includeInactive=true`,
			{ headers: { Cookie: cashier } },
		);
		expect(includeInactive.status).toBe(403);
	});

	// PNTC: PM-N02
	it("PM-N02 checkout rejects inactive and unknown payment methods", async () => {
		const createPm = await SELF.fetch(`${API}/payment-methods`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Cookie: admin,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				name: "Transfer Off",
				type: "manual",
				isActive: false,
			}),
		});
		const pmId = ((await createPm.json()) as { data: { id: number } }).data.id;

		const orderRes = await SELF.fetch(`${API}/orders`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": "pm-order-1",
				Cookie: cashier,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				items: [{ productId: "pm-p1", quantity: 1 }],
			}),
		});
		expect(orderRes.status).toBe(201);
		const orderId = ((await orderRes.json()) as { data: { id: string } }).data
			.id;

		const payInactive = await SELF.fetch(
			`${API}/orders/${orderId}/pay/manual`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Idempotency-Key": "pm-pay-1",
					Cookie: cashier,
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ paymentMethodId: pmId, cashReceived: 12000 }),
			},
		);
		expect(payInactive.status).toBe(400);

		const payUnknown = await SELF.fetch(`${API}/orders/${orderId}/pay/manual`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": "pm-pay-2",
				Cookie: cashier,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ paymentMethodId: 999999, cashReceived: 12000 }),
		});
		expect(payUnknown.status).toBe(404);
	});
});
