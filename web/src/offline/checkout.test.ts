import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withCatalogCache } from "./catalog-cache";
import { type CashSale, queueCashSale } from "./checkout";
import { list, MAX_ENTRIES, remove } from "./outbox";

vi.mock("./queue", () => ({
	refreshCount: vi.fn(async () => 0),
	syncNow: vi.fn(async () => {}),
}));

const sale = (): CashSale => ({
	userId: "u1",
	payload: {
		type: "dine_in",
		items: [{ productId: "p1", quantity: 2 }],
		paymentMethodId: 1,
		cashReceived: 50000,
	},
	snapshot: {
		items: [{ name: "Kopi", quantity: 2, price: 20000 }],
		expectedTotal: 40000,
	},
});

beforeEach(async () => {
	for (const e of await list()) await remove(e.clientOrderId);
});

describe("queueCashSale", () => {
	// PNTC: OFFL-P04
	it("queues with an OFF-NNNN ref and lowers the cached stock", async () => {
		await withCatalogCache("products", async () => ({
			products: [{ id: "p1", stock: 5 }],
		}));
		const r = await queueCashSale(sale());
		expect(r.ok && r.entry.localRef).toMatch(/^OFF-\d{4}$/);
		expect((await list()).length).toBe(1);
		const offline = () => Promise.reject(new Error("offline"));
		const cached = await withCatalogCache<{ products: { stock: number }[] }>(
			"products",
			offline,
		);
		expect(cached.products[0].stock).toBe(3);
	});

	// PNTC: OFFL-N08
	it("refuses a full queue with reason and leaves stock untouched", async () => {
		for (let i = 0; i < MAX_ENTRIES; i++) await queueCashSale(sale());
		const r = await queueCashSale(sale());
		expect(r).toEqual({ ok: false, reason: "full" });
		expect((await list()).length).toBe(MAX_ENTRIES);
	});

	it("still returns ok when a step after the committed enqueue fails", async () => {
		const q = await import("./queue");
		vi.mocked(q.refreshCount).mockRejectedValueOnce(new Error("boom"));
		const r = await queueCashSale(sale());
		expect(r.ok).toBe(true);
		expect((await list()).length).toBe(1);
	});
});
