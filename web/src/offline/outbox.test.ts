import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearIfEmpty,
	type EnqueueInput,
	enqueue,
	list,
	MAX_AGE_MS,
	MAX_ENTRIES,
	OutboxLimitError,
	remove,
	unsynced,
	update,
} from "./outbox";

const input = (over: Partial<EnqueueInput> = {}): EnqueueInput => ({
	localRef: "OFF-0001",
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
	...over,
});

beforeEach(async () => {
	for (const e of await list()) await remove(e.clientOrderId);
	vi.unstubAllGlobals();
});

describe("outbox", () => {
	it("enqueues with generated ids and distinct keys, lists by createdAtClient", async () => {
		const ago = (h: number) =>
			new Date(Date.now() - h * 3600_000).toISOString();
		const [t1, t2] = [ago(2), ago(1)];
		const { entry } = await enqueue(input({ createdAtClient: t2 }));
		await enqueue(input({ createdAtClient: t1 }));
		expect(entry.keys.create).not.toBe(entry.keys.pay);
		expect(entry.state).toBe("pending");
		const all = await list();
		expect(all.map((e) => e.createdAtClient)).toEqual([t1, t2]);
	});

	it("requests persistent storage once, never blocks enqueue, keeps the answer", async () => {
		vi.resetModules();
		const fresh = await import("./outbox");
		let grant: (v: boolean) => void = () => {};
		const persist = vi.fn(() => new Promise<boolean>((r) => (grant = r)));
		vi.stubGlobal("navigator", { storage: { persist } });
		const first = await fresh.enqueue(input()); // resolves while persist is pending
		const second = await fresh.enqueue(input());
		grant(false);
		expect(await first.persisted).toBe(false);
		expect(await second.persisted).toBe(false);
		expect(persist).toHaveBeenCalledTimes(1);
	});

	it("reports persisted=false when persist is unavailable", async () => {
		vi.resetModules();
		const fresh = await import("./outbox");
		vi.stubGlobal("navigator", {});
		expect(await (await fresh.enqueue(input())).persisted).toBe(false);
	});

	it("stores only whitelisted payload/snapshot fields", async () => {
		const dirty = input() as EnqueueInput & Record<string, unknown>;
		dirty.customerName = "Budi";
		(dirty.payload as Record<string, unknown>).customerPhone = "0812";
		(dirty.snapshot.items[0] as Record<string, unknown>).secret = "x";
		const { entry } = await enqueue(dirty);
		expect(JSON.stringify(await list())).not.toMatch(/Budi|0812|secret/);
		expect(entry).not.toHaveProperty("customerName");
	});

	it("reopens after the database connection is closed under it", async () => {
		await enqueue(input());
		await new Promise<void>((resolve, reject) => {
			const r = indexedDB.deleteDatabase("pos-outbox");
			r.onsuccess = () => resolve();
			r.onerror = () => reject(r.error);
		});
		expect(await list()).toEqual([]);
		await enqueue(input());
		expect(await list()).toHaveLength(1);
	});

	it("rejects the 51st entry", async () => {
		for (let i = 0; i < MAX_ENTRIES; i++) await enqueue(input());
		await expect(enqueue(input())).rejects.toMatchObject({ reason: "full" });
		expect(await list()).toHaveLength(MAX_ENTRIES);
	});

	it("rejects when the oldest entry is >= 23 h old", async () => {
		const now = Date.now();
		await enqueue(
			input({ createdAtClient: new Date(now - MAX_AGE_MS).toISOString() }),
			now,
		);
		await expect(enqueue(input(), now)).rejects.toBeInstanceOf(
			OutboxLimitError,
		);
		expect(await list()).toHaveLength(1);
	});

	it("update applies atomically and can skip", async () => {
		const { entry } = await enqueue(input());
		expect(await update(entry.clientOrderId, () => undefined)).toBeUndefined();
		const next = await update(entry.clientOrderId, (e) => ({
			...e,
			attempts: 3,
		}));
		expect(next?.attempts).toBe(3);
		expect((await list())[0].attempts).toBe(3);
		expect(await update("missing", (e) => e)).toBeUndefined();
	});

	it("remove deletes the entry", async () => {
		const { entry } = await enqueue(input());
		await remove(entry.clientOrderId);
		expect(await list()).toEqual([]);
	});

	// PNTC: OFFL-N09 OFFL-N10 OFFL-P06
	it("clearIfEmpty reports the count and keeps every entry; unsynced counts all states and users", async () => {
		expect(await clearIfEmpty()).toBe(0);
		expect(await unsynced()).toBe(0);
		const { entry } = await enqueue(input({ userId: "other" }));
		await update(entry.clientOrderId, (e) => ({ ...e, state: "conflict" }));
		await enqueue(input());
		expect(await unsynced()).toBe(2);
		expect(await clearIfEmpty()).toBe(2);
		expect((await list()).length).toBe(2);
		for (const e of await list()) await remove(e.clientOrderId);
		expect(await clearIfEmpty()).toBe(0);
	});
});
