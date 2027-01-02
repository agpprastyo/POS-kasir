/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("orders print and kitchen status", () => {
	let cashier = "";
	let orderId = "";
	let itemId = "";

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cashier = await seedAndSignIn("cashier-pk", "cashier", { name: "Budi" });
		await seedProduct("pk-p1", {
			name: "Kopi Susu",
			price: 18000,
			costPrice: 8000,
			stock: 20,
		});

		const created = await SELF.fetch(`${API}/orders`, {
			method: "POST",
			headers: {
				Cookie: cashier,
				"Content-Type": "application/json",
				"Idempotency-Key": "pk-ord-1",
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({
				items: [{ productId: "pk-p1", quantity: 2 }],
			}),
		});
		expect(created.status).toBe(201);
		const body = (await created.json()) as {
			data: { id: string; items: { id: string }[] };
		};
		orderId = body.data.id;
		itemId = body.data.items[0]?.id ?? "";
	});

	it("returns 404 for missing order print-data and 200 ESC/POS payload for existing order", async () => {
		const missing = await SELF.fetch(`${API}/orders/missing-id/print-data`, {
			headers: { Cookie: cashier },
		});
		expect(missing.status).toBe(404);

		const res = await SELF.fetch(`${API}/orders/${orderId}/print-data`, {
			headers: { Cookie: cashier },
		});
		expect(res.status).toBe(200);
		const json = (await res.json()) as {
			data: { storeName: string; items: { name: string }[] };
		};
		expect(json.data.items[0]?.name).toBe("Kopi Susu");
	});

	it("validates and updates item kitchen status", async () => {
		const bad = await SELF.fetch(
			`${API}/orders/${orderId}/items/${itemId}/kitchen-status`,
			{
				method: "PATCH",
				headers: { Cookie: cashier, "Content-Type": "application/json" },
				body: JSON.stringify({ kitchenStatus: "invalid" }),
			},
		);
		expect(bad.status).toBe(400);

		const missing = await SELF.fetch(
			`${API}/orders/${orderId}/items/missing-item/kitchen-status`,
			{
				method: "PATCH",
				headers: { Cookie: cashier, "Content-Type": "application/json" },
				body: JSON.stringify({ kitchenStatus: "ready" }),
			},
		);
		expect(missing.status).toBe(404);

		const ok = await SELF.fetch(
			`${API}/orders/${orderId}/items/${itemId}/kitchen-status`,
			{
				method: "PATCH",
				headers: { Cookie: cashier, "Content-Type": "application/json" },
				body: JSON.stringify({ kitchenStatus: "preparing" }),
			},
		);
		expect(ok.status).toBe(200);
		const json = (await ok.json()) as { data: { kitchenStatus: string } };
		expect(json.data.kitchenStatus).toBe("preparing");
	});
});
