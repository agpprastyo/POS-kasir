// @vitest-environment jsdom
import "fake-indexeddb/auto";
import {
	beforeEach,
	describe,
	expect,
	it,
	type MockInstance,
	vi,
} from "vitest";
import { enqueue, list, remove } from "./outbox";
import {
	FALLBACK_RETRY_MS,
	MIN_RETRY_MS,
	refreshCount,
	startQueue,
	syncNow,
} from "./queue";

const h = vi.hoisted(() => ({
	get: vi.fn(),
	sync: vi.fn(),
}));
vi.mock("../lib/api/client", () => ({ authAxiosInstance: { get: h.get } }));
vi.mock("./sync", () => ({ syncOutbox: h.sync }));

const add = () =>
	enqueue({
		localRef: "OFF-0001",
		userId: "u1",
		payload: {
			type: "dine_in",
			items: [{ productId: "p1", quantity: 1 }],
			paymentMethodId: 1,
			cashReceived: 50000,
		},
		snapshot: { items: [], expectedTotal: 40000 },
	});

let timers: MockInstance<typeof setTimeout>;

beforeEach(async () => {
	for (const e of await list()) await remove(e.clientOrderId);
	await refreshCount();
	h.get.mockReset().mockResolvedValue({ data: { user: { id: "u1" } } });
	h.sync.mockReset().mockResolvedValue({ synced: 1, conflicts: 0 });
	timers = vi
		.spyOn(globalThis, "setTimeout")
		.mockImplementation((() => 0) as never);
	vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});

// PNTC: OFFL-P03
describe("queue", () => {
	it("counts outbox entries", async () => {
		expect(await refreshCount()).toBe(0);
		await add();
		await add();
		expect(await refreshCount()).toBe(2);
	});

	it("skips session lookup and sync when the queue is empty", async () => {
		await syncNow();
		expect(h.get).not.toHaveBeenCalled();
		expect(h.sync).not.toHaveBeenCalled();
	});

	it("syncs as the session user and refreshes the count", async () => {
		await add();
		h.sync.mockImplementation(async () => {
			for (const e of await list()) await remove(e.clientOrderId);
			return { synced: 1, conflicts: 0 };
		});
		await syncNow();
		expect(h.sync).toHaveBeenCalledWith({ userId: "u1" });
		expect(await refreshCount()).toBe(0);
		expect(timers).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N06
	it("concurrent triggers share one run (no duplicate send)", async () => {
		await add();
		await Promise.all([syncNow(), syncNow(), syncNow()]);
		expect(h.get).toHaveBeenCalledTimes(1);
		expect(h.sync).toHaveBeenCalledTimes(1);
	});

	// PNTC: OFFL-N07
	it("keeps entries and arms a retry when the processor asks for one", async () => {
		await add();
		h.sync.mockResolvedValue({
			synced: 0,
			conflicts: 0,
			retryAt: Date.now() + 5e3,
		});
		await syncNow();
		expect(await refreshCount()).toBe(1);
		expect(timers).toHaveBeenCalledTimes(1);
		const delay = timers.mock.calls[0][1] as number;
		expect(delay).toBeGreaterThanOrEqual(MIN_RETRY_MS);
		expect(delay).toBeLessThanOrEqual(5e3);
	});

	it("keeps entries and retries after a failure", async () => {
		await add();
		h.sync.mockRejectedValue(new Error("boom"));
		await syncNow();
		expect(await refreshCount()).toBe(1);
		expect(timers.mock.calls[0][1]).toBeLessThanOrEqual(FALLBACK_RETRY_MS);
	});

	it("does not poll while offline", async () => {
		await add();
		vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		h.sync.mockResolvedValue({ synced: 0, conflicts: 0, stopped: "offline" });
		await syncNow();
		expect(timers).not.toHaveBeenCalled();
	});

	it("stops without a retry timer on 401 or a dead session", async () => {
		await add();
		h.sync.mockResolvedValue({
			synced: 0,
			conflicts: 0,
			stopped: "unauthorized",
		});
		await syncNow();
		h.get.mockResolvedValue({ data: null });
		await syncNow();
		expect(h.sync).toHaveBeenCalledTimes(1);
		expect(timers).not.toHaveBeenCalled();
		expect(await refreshCount()).toBe(1);
	});

	it("triggers on app load, online and tab visible, wired once", async () => {
		await add();
		startQueue();
		startQueue();
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(1));
		dispatchEvent(new Event("online"));
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(2));
		document.dispatchEvent(new Event("visibilitychange"));
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(3));
		vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
		await syncNow();
		expect(h.sync).toHaveBeenCalledTimes(4);
	});
});
