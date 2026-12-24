import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	type EnqueueInput,
	enqueue,
	guardCounts,
	guardLogout,
	list,
	MAX_AGE_MS,
	MAX_ENTRIES,
	OutboxLimitError,
	remove,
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
	it("guards block only on this user's sendable entries; conflicts and other users are kept, never deleted", async () => {
		expect(await guardCounts("u1")).toEqual({ blocking: 0, kept: 0 });
		const { entry } = await enqueue(input());
		await update(entry.clientOrderId, (e) => ({ ...e, state: "conflict" }));
		await enqueue(input({ userId: "other" }));
		// Only unsendable entries: neither guard blocks, nothing is wiped.
		expect(await guardCounts("u1")).toEqual({ blocking: 0, kept: 2 });
		expect(await guardLogout("u1")).toEqual({ blocking: 0, kept: 2 });
		expect((await list()).length).toBe(2);
		// A pending entry of the session user blocks (a syncing one too).
		const { entry: mine } = await enqueue(input());
		expect(await guardCounts("u1")).toEqual({ blocking: 1, kept: 2 });
		await update(mine.clientOrderId, (e) => ({ ...e, state: "syncing" }));
		expect(await guardLogout("u1")).toEqual({ blocking: 1, kept: 2 });
		expect((await list()).length).toBe(3);
		// No session user: nothing is theirs.
		expect(await guardCounts(undefined)).toEqual({ blocking: 0, kept: 3 });
	});

	it("guardLogout wipes the store only when it is completely empty", async () => {
		expect(await guardLogout("u1")).toEqual({ blocking: 0, kept: 0 });
		expect(await list()).toEqual([]);
	});
});

describe("outbox guards on a storage error", () => {
	// PNTC: OFFL-N25
	it("guardCounts and guardLogout reject (fail closed) when IndexedDB cannot be opened", async () => {
		vi.resetModules();
		const fresh = await import("./outbox");
		vi.stubGlobal("indexedDB", {
			open: () => {
				throw new Error("blocked");
			},
		});
		await expect(fresh.guardCounts("u1")).rejects.toThrow("blocked");
		await expect(fresh.guardLogout("u1")).rejects.toThrow("blocked");
	});

	// PNTC: OFFL-N25
	it("an open that never settles rejects after the timeout and can be retried", async () => {
		vi.useFakeTimers();
		try {
			vi.resetModules();
			const fresh = await import("./outbox");
			const hung = vi.fn(() => ({}));
			vi.stubGlobal("indexedDB", { open: hung });
			const p = fresh.guardCounts("u1");
			const caught = p.catch((e: Error) => e.message);
			await vi.advanceTimersByTimeAsync(fresh.OPEN_TIMEOUT_MS);
			expect(await caught).toBe("IndexedDB open timeout");
			// The failed open is not cached: the next try opens again.
			void fresh.guardCounts("u1").catch(() => {});
			expect(hung).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
			vi.unstubAllGlobals();
		}
	});

	// PNTC: OFFL-N25
	it("an open that succeeds after the timeout is closed, not cached", async () => {
		vi.useFakeTimers();
		try {
			vi.resetModules();
			const fresh = await import("./outbox");
			const req: Record<string, unknown> = {};
			const close = vi.fn();
			const open = vi.fn(() => req);
			vi.stubGlobal("indexedDB", { open });
			const caught = fresh.guardCounts("u1").catch((e: Error) => e.message);
			await vi.advanceTimersByTimeAsync(fresh.OPEN_TIMEOUT_MS);
			expect(await caught).toBe("IndexedDB open timeout");
			req.result = { close };
			(req.onsuccess as () => void)();
			expect(close).toHaveBeenCalledTimes(1);
			void fresh.guardCounts("u1").catch(() => {});
			expect(open).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
			vi.unstubAllGlobals();
		}
	});
});
