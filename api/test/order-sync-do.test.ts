/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn, seedProduct } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const WS = "http://localhost:8787/api/v1/ws";

type Msg = { type: string; orderId?: string; [k: string]: unknown };

// Resolves on the next message matching `type`; the test timeout fails it if none arrives.
function inbox(ws: WebSocket) {
	const seen: Msg[] = [];
	const waiters: Array<() => void> = [];
	ws.addEventListener("message", (e) => {
		seen.push(JSON.parse(e.data as string));
		for (const w of waiters.splice(0)) w();
	});
	return async (type: string): Promise<Msg> => {
		for (;;) {
			const i = seen.findIndex((m) => m.type === type);
			if (i >= 0) return seen.splice(i, 1)[0] as Msg;
			await new Promise<void>((r) => waiters.push(r));
		}
	};
}

async function connect(cookie: string) {
	const res = await SELF.fetch(WS, {
		headers: { Upgrade: "websocket", Cookie: cookie },
	});
	expect(res.status).toBe(101);
	const ws = res.webSocket as WebSocket;
	ws.accept();
	return { ws, next: inbox(ws) };
}

describe("OrderSyncDO over /api/v1/ws (#368)", () => {
	let cookie = "";
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		cookie = await seedAndSignIn("ws-csh", "cashier");
	});

	it("WS-P01 authenticated clients get 101 and a welcome message, then broadcasts reach every client", async () => {
		const a = await connect(cookie);
		const b = await connect(cookie);
		expect((await a.next("connected")).message).toMatch(/connected/i);
		await b.next("connected");

		const stub = (env as unknown as Env).ORDER_SYNC_DO.getByName(
			"default-store",
		);
		const event = {
			type: "order:created" as const,
			orderId: "ws-ord-1",
			orderNumber: "ORD-WS1",
			status: "open",
			timestamp: "2026-01-01T00:00:00.000Z",
		};
		expect(await stub.broadcastOrderEvent(event)).toBe(2);
		expect(await a.next("order:created")).toEqual(event);
		expect(await b.next("order:created")).toEqual(event);

		a.ws.close();
		b.ws.close();
	});

	it("WS-P01 an order created through the API is pushed to a connected client", async () => {
		const c = await connect(cookie);
		await c.next("connected");
		await seedProduct("ws-p1", { stock: 5 });
		const res = await SELF.fetch("http://localhost:8787/api/v1/orders", {
			method: "POST",
			headers: {
				Cookie: cookie,
				"Content-Type": "application/json",
				"Idempotency-Key": "ws-1",
				Origin: "http://localhost:5173",
			},
			body: JSON.stringify({ items: [{ productId: "ws-p1", quantity: 1 }] }),
		});
		expect(res.status).toBe(201);
		const { data } = (await res.json()) as { data: { id: string } };
		const msg = await c.next("order:created");
		expect(msg).toMatchObject({ orderId: data.id, status: "open" });
		c.ws.close();
	});

	it("WS-P01 ping gets pong", async () => {
		const c = await connect(cookie);
		await c.next("connected");
		c.ws.send("ping");
		await c.next("pong");
		c.ws.close();
	});

	it("WS-N01 websocket upgrade without a session is rejected with 401", async () => {
		const res = await SELF.fetch(WS, { headers: { Upgrade: "websocket" } });
		expect(res.status).toBe(401);
		expect(res.webSocket).toBeNull();
	});

	it("WS-N01 authenticated request without Upgrade answers 426", async () => {
		const res = await SELF.fetch(WS, { headers: { Cookie: cookie } });
		expect(res.status).toBe(426);
	});
});
