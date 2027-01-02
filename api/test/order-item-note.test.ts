/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

let seq = 0;

describe("POST /orders item note (#647)", () => {
	let cashier = "";
	const post = (
		items: Array<{ productId: string; quantity: number; note?: string }>,
		extra: object = {},
		key = `note-${++seq}`,
	) =>
		SELF.fetch(`${API}/orders`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Idempotency-Key": key,
				Cookie: cashier,
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ items, ...extra }),
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cashier = await seedAndSignIn("note-c1", "cashier");
		await seedProduct("note-p1", {
			name: "Es Kopi",
			price: 15000,
			costPrice: 6000,
			stock: 100,
		});
	});

	// PNTC: ORD-P24
	it("ORD-P24 trims and persists note, returns it on GET and idempotent replay", async () => {
		const res = await post(
			[{ productId: "note-p1", quantity: 1, note: "  no sugar  " }],
			{ clientOrderId: "note-off-1" },
		);
		expect(res.status).toBe(201);
		const created = (await res.json()) as {
			data: { id: string; items: Array<{ note: string | null }> };
		};
		expect(created.data.items[0]?.note).toBe("no sugar");

		const detail = await SELF.fetch(`${API}/orders/${created.data.id}`, {
			headers: { Cookie: cashier },
		});
		expect(detail.status).toBe(200);
		const detailBody = (await detail.json()) as {
			data: { items: Array<{ note: string | null }> };
		};
		expect(detailBody.data.items[0]?.note).toBe("no sugar");

		const list = await SELF.fetch(`${API}/orders`, {
			headers: { Cookie: cashier },
		});
		expect(list.status).toBe(200);
		const listBody = (await list.json()) as {
			data: Array<{
				id: string;
				items: Array<{ note: string | null }>;
			}>;
		};
		const listedOrder = listBody.data.find(
			(order) => order.id === created.data.id,
		);
		expect(listedOrder?.items[0]?.note).toBe("no sugar");

		const replay = await post(
			[{ productId: "note-p1", quantity: 1, note: "different note" }],
			{ clientOrderId: "note-off-1" },
		);
		expect(replay.status).toBe(200);
		const replayBody = (await replay.json()) as {
			data: { id: string; items: Array<{ note: string | null }> };
		};
		expect(replayBody.data.id).toBe(created.data.id);
		expect(replayBody.data.items[0]?.note).toBe("no sugar");
	});

	// PNTC: ORD-N29
	it("ORD-N29 stores whitespace-only or omitted note as null, rejects > 200 chars with 400", async () => {
		const wsRes = await post([
			{ productId: "note-p1", quantity: 1, note: "   \t  " },
			{ productId: "note-p1", quantity: 1 },
		]);
		expect(wsRes.status).toBe(201);
		const wsBody = (await wsRes.json()) as {
			data: { items: Array<{ note: string | null }> };
		};
		expect(wsBody.data.items.map((i) => i.note)).toEqual([null, null]);

		const tooLong = await post([
			{ productId: "note-p1", quantity: 1, note: "a".repeat(201) },
		]);
		expect(tooLong.status).toBe(400);
	});
});
