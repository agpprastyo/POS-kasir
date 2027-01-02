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

	it("GET /orders returns items and notes across 100 orders", async () => {
		const orders = Array.from({ length: 100 }, (_, index) => ({
			id: `note-list-order-${String(index).padStart(3, "0")}`,
			orderNumber: `NOTE-LIST-${String(index).padStart(3, "0")}`,
			createdAt: `2099-01-01 00:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}`,
		}));
		const statements: D1PreparedStatement[] = [];
		for (let i = 0; i < orders.length; i += 25) {
			const chunk = orders.slice(i, i + 25);
			const values = chunk.map(() => "(?, 'default', ?, ?)").join(", ");
			statements.push(
				db()
					.prepare(
						`INSERT INTO orders (id, workspace_id, order_number, created_at) VALUES ${values}`,
					)
					.bind(
						...chunk.flatMap((order) => [
							order.id,
							order.orderNumber,
							order.createdAt,
						]),
					),
			);
		}
		for (let i = 0; i < orders.length; i += 10) {
			const chunk = orders.slice(i, i + 10);
			const values = chunk
				.map(
					() =>
						"(?, 'default', ?, 'note-p1', 'Es Kopi', 1, 15000, 15000, 15000, ?)",
				)
				.join(", ");
			statements.push(
				db()
					.prepare(
						`INSERT INTO order_items (id, workspace_id, order_id, product_id, product_name, quantity, price_at_sale, subtotal, net_subtotal, note) VALUES ${values}`,
					)
					.bind(
						...chunk.flatMap((order, offset) => [
							`note-list-item-${String(i + offset).padStart(3, "0")}`,
							order.id,
							`history note ${i + offset}`,
						]),
					),
			);
		}
		await db().batch(statements);

		const res = await SELF.fetch(`${API}/orders`, {
			headers: { Cookie: cashier },
		});
		expect(res.status).toBe(200);
		const body = (await res.json()) as {
			data: Array<{
				id: string;
				items: Array<{ note: string | null }>;
			}>;
		};
		expect(body.data).toHaveLength(100);
		for (const index of [0, 49, 50, 99]) {
			const order = body.data.find(
				(candidate) => candidate.id === orders[index]?.id,
			);
			expect(order?.items).toHaveLength(1);
			expect(order?.items[0]?.note).toBe(`history note ${index}`);
		}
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
