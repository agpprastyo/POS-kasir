// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../lib/api/http";
import { meQueryOptions } from "../lib/api/query/auth";
import { makeQueryClient } from "../lib/queryClient";
import { type EnqueueInput, enqueue, list, remove, update } from "./outbox";
import {
	FALLBACK_RETRY_MS,
	MIN_RETRY_MS,
	promptRelogin,
	refreshCount,
	SESSION_TIMEOUT_MS,
	startQueue,
	syncNow,
} from "./queue";

const h = vi.hoisted(() => ({
	get: vi.fn(),
	sync: vi.fn(),
	toast: vi.fn(),
	guardFails: false,
}));
vi.mock("../lib/api/client", () => ({
	authHttp: { get: h.get },
	loginPath: () => "/id/login",
}));
vi.mock("./outbox", async (orig) => {
	const real = await orig<typeof import("./outbox")>();
	return {
		...real,
		guardCounts: (u?: string) =>
			h.guardFails ? Promise.reject(new Error("idb")) : real.guardCounts(u),
	};
});
vi.mock("./sync", () => ({ syncOutbox: h.sync }));
vi.mock("../lib/toast", () => ({ toast: { error: h.toast } }));

const inputFor = (userId: string): EnqueueInput => ({
	localRef: "OFF-0001",
	userId,
	payload: {
		type: "dine_in",
		items: [{ productId: "p1", quantity: 1 }],
		paymentMethodId: 1,
		cashReceived: 50000,
	},
	snapshot: { items: [], expectedTotal: 40000 },
});
const add = () => enqueue(inputFor("u1"));

const armed = new Map<number, { fn: () => void; ms: number }>();
let seq = 1e6;
const retryTimers = () => armed.size;
// Delay is `retryAt - Date.now()`: allow a few ms of drift.
const fallbackDelay = () => {
	const ms = [...armed.values()][0].ms;
	return ms <= FALLBACK_RETRY_MS && ms > FALLBACK_RETRY_MS - 1000;
};
/** Fires every captured timer (retry or session deadline) and lets the run settle. */
const fire = async () => {
	for (const [id, t] of [...armed]) {
		armed.delete(id);
		t.fn();
	}
	await new Promise((r) => setImmediate(r));
};

beforeEach(async () => {
	for (const e of await list()) await remove(e.clientOrderId);
	await refreshCount();
	h.get.mockReset().mockResolvedValue({ data: { user: { id: "u1" } } });
	h.toast.mockReset();
	h.guardFails = false;
	// Fresh empty client per test: `current` never leaks a previous test's user.
	makeQueryClient();
	h.sync.mockReset().mockResolvedValue({ synced: 1, conflicts: 0 });
	armed.clear();
	// fake-indexeddb needs real short timers: capture only the >= 1 s ones this module arms.
	const realSet = globalThis.setTimeout;
	const realClear = globalThis.clearTimeout;
	vi.spyOn(globalThis, "setTimeout").mockImplementation(((
		fn: () => void,
		ms?: number,
		...a: unknown[]
	) => {
		if ((ms ?? 0) < 1000) return realSet(fn, ms, ...a);
		const id = ++seq;
		armed.set(id, { fn, ms: ms as number });
		return id;
	}) as never);
	vi.spyOn(globalThis, "clearTimeout").mockImplementation(((id: number) => {
		if (!armed.delete(id)) realClear(id);
	}) as never);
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
		expect(h.sync).toHaveBeenCalledWith(
			expect.objectContaining({ userId: "u1" }),
		);
		expect(await refreshCount()).toBe(0);
		expect(retryTimers()).toBe(0);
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
		expect(retryTimers()).toBe(1);
		const [{ ms }] = armed.values();
		expect(ms).toBeGreaterThanOrEqual(MIN_RETRY_MS);
		expect(ms).toBeLessThanOrEqual(5e3);
		await fire();
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(2));
	});

	it("keeps entries and retries after a failure", async () => {
		await add();
		h.sync.mockRejectedValue(new Error("boom"));
		await syncNow();
		expect(await refreshCount()).toBe(1);
		expect(retryTimers()).toBe(1);
		expect(fallbackDelay()).toBe(true);
		await fire();
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(2));
	});

	it("does not poll while offline", async () => {
		await add();
		vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
		h.sync.mockResolvedValue({ synced: 0, conflicts: 0, stopped: "offline" });
		await syncNow();
		expect(retryTimers()).toBe(0);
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
		expect(retryTimers()).toBe(0);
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
		await new Promise((r) => setImmediate(r));
		expect(h.sync).toHaveBeenCalledTimes(3);
	});

	it("a hung get-session times out, frees the run, retries with backoff", async () => {
		await add();
		h.get.mockImplementationOnce(
			(_url: string, cfg: { signal: AbortSignal }) =>
				new Promise((_, reject) =>
					cfg.signal.addEventListener("abort", () =>
						reject(new Error("aborted")),
					),
				),
		);
		const first = syncNow();
		await vi.waitFor(() => expect(armed.size).toBe(1));
		expect([...armed.values()][0].ms).toBe(SESSION_TIMEOUT_MS);
		await fire();
		await first;
		expect(h.sync).not.toHaveBeenCalled();
		expect(await refreshCount()).toBe(1);
		// Retry timer armed; the next trigger is a fresh run, not the dead promise.
		expect(retryTimers()).toBe(1);
		expect(fallbackDelay()).toBe(true);
		await fire();
		await vi.waitFor(() => expect(h.sync).toHaveBeenCalledTimes(1));
	});

	it("get-session failure other than 401 keeps entries and retries", async () => {
		await add();
		h.get.mockRejectedValueOnce(new HttpError("Network Error"));
		await syncNow();
		expect(retryTimers()).toBe(1);
		expect(await refreshCount()).toBe(1);
	});

	it("get-session 401 arms no retry timer", async () => {
		await add();
		h.get.mockRejectedValue(
			new HttpError("x", { status: 401, data: {}, headers: {} }),
		);
		await syncNow();
		expect(retryTimers()).toBe(0);
		expect(h.sync).not.toHaveBeenCalled();
		expect(await refreshCount()).toBe(1);
	});

	it("manual retry forces an immediate attempt, still single-flight", async () => {
		await add();
		await Promise.all([syncNow(true), syncNow(true), syncNow()]);
		expect(h.sync).toHaveBeenCalledTimes(1);
		expect(h.sync.mock.calls[0][0]).toMatchObject({ force: true });
		await syncNow();
		expect(h.sync.mock.calls[1][0]).toMatchObject({ force: false });
	});

	it("rechecks the session user between entries", async () => {
		await add();
		await syncNow();
		const { sessionStillValid } = h.sync.mock.calls[0][0];
		expect(await sessionStillValid()).toBe(true);
		h.get.mockResolvedValue({ data: { user: { id: "u2" } } });
		expect(await sessionStillValid()).toBe(false);
	});

	// PNTC: OFFL-N11
	it("401 with queued sales asks for a re-login, keeps the queue, arms no timer", async () => {
		await add();
		h.sync.mockResolvedValue({
			synced: 0,
			conflicts: 0,
			stopped: "unauthorized",
		});
		await syncNow();
		expect(h.toast).toHaveBeenCalledTimes(1);
		expect(h.toast.mock.calls[0][1]).toMatchObject({ id: "relogin" });
		expect(retryTimers()).toBe(0);
		expect(await refreshCount()).toBe(1);
	});

	// PNTC: OFFL-N27
	it("403 tells the user, keeps the queue, arms no timer", async () => {
		await add();
		await add();
		h.sync.mockResolvedValue({
			synced: 0,
			conflicts: 0,
			stopped: "forbidden",
		});
		await syncNow();
		expect(h.toast).toHaveBeenCalledTimes(1);
		expect(h.toast.mock.calls[0][1]).toMatchObject({ id: "sync-forbidden" });
		await syncNow();
		expect(h.toast).toHaveBeenCalledTimes(1);
		h.sync.mockResolvedValueOnce({ synced: 0, conflicts: 0 });
		await syncNow();
		await syncNow();
		expect(h.toast).toHaveBeenCalledTimes(2);
		expect(retryTimers()).toBe(0);
		expect(await refreshCount()).toBe(2);
	});

	it("promptRelogin does nothing on an empty queue (caller redirects)", async () => {
		expect(await promptRelogin("u1")).toBe(false);
		expect(h.toast).not.toHaveBeenCalled();
		await add();
		expect(await promptRelogin("u1")).toBe(true);
	});

	it("promptRelogin ignores conflicts and other users' entries so the 401 still redirects", async () => {
		const { entry } = await add();
		await update(entry.clientOrderId, (e) => ({ ...e, state: "conflict" }));
		await enqueue(inputFor("u2"));
		expect(await promptRelogin("u1")).toBe(false);
		expect(await promptRelogin("u2")).toBe(true);
		expect(h.toast).toHaveBeenCalledTimes(1);
	});

	// PNTC: OFFL-N11
	it("promptRelogin resolves the user from the live session when no sync ran", async () => {
		await add();
		// No sync run in this tab: nothing was learned from `get-session`.
		expect(await promptRelogin()).toBe(false);
		makeQueryClient().setQueryData(meQueryOptions().queryKey, { id: "u2" });
		expect(await promptRelogin()).toBe(false);
		makeQueryClient().setQueryData(meQueryOptions().queryKey, { id: "u1" });
		expect(await promptRelogin()).toBe(true);
		expect(h.get).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N11
	it("promptRelogin fails open when the guard cannot read the queue (redirect proceeds)", async () => {
		await add();
		h.guardFails = true;
		expect(await promptRelogin("u1")).toBe(false);
		expect(h.toast).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N11
	it("promptRelogin fails open when the live user cannot be resolved", async () => {
		await add();
		// No query client data for `me`: the user is undefined, nothing counts as theirs.
		expect(await promptRelogin()).toBe(false);
		expect(h.toast).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N11
	it("the relogin toast keeps one id so repeated 401s do not stack", async () => {
		await add();
		await promptRelogin("u1");
		await promptRelogin("u1");
		expect(h.toast.mock.calls.map((c) => c[1].id)).toEqual([
			"relogin",
			"relogin",
		]);
	});
});
