import { useSyncExternalStore } from "react";
import { authAxiosInstance } from "../lib/api/client";
import { list } from "./outbox";
import { syncOutbox } from "./sync";

/**
 * Outbox status store and sync triggers (docs/offline-mode.md "Alur sinkron"):
 * queue count for the shell indicator, single-flight `syncNow`, a retry timer,
 * and the `online` / tab-visible / app-load triggers. Dynamic-import only.
 */
export type QueueState = { count: number; syncing: boolean };

/** Shortest and fallback delay before a retry when the processor gave no hint. */
export const MIN_RETRY_MS = 2e3;
export const FALLBACK_RETRY_MS = 15e3;

let state: QueueState = { count: 0, syncing: false };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
	listeners.add(cb);
	return () => {
		listeners.delete(cb);
	};
};
const set = (next: Partial<QueueState>) => {
	const merged = { ...state, ...next };
	if (merged.count === state.count && merged.syncing === state.syncing) return;
	state = merged;
	for (const l of listeners) l();
};

export const useQueueState = () =>
	useSyncExternalStore(
		subscribe,
		() => state,
		() => state,
	);

/** Re-reads the outbox size (call after enqueue); 0 when IndexedDB is unavailable. */
export async function refreshCount(): Promise<number> {
	let count = 0;
	try {
		count = (await list()).length;
	} catch {
		// Private mode or blocked storage: nothing queued that we can see.
	}
	set({ count });
	return count;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let inflight: Promise<void> | undefined;

/**
 * Sends due entries of the signed-in user. One run per tab (concurrent calls
 * share it); the server idempotency keys stay the real duplicate guard.
 * Failures keep every entry and arm a retry timer.
 */
export const syncNow = (): Promise<void> =>
	(inflight ??= run().finally(() => {
		inflight = undefined;
	}));

async function run(): Promise<void> {
	clearTimeout(timer);
	if (!(await refreshCount())) return;
	set({ syncing: true });
	let retryAt: number | undefined;
	try {
		// Not axiosInstance: a dead session must not redirect, the queue stays.
		const res = await authAxiosInstance.get("/get-session");
		const userId = res.data?.user?.id as string | undefined;
		if (!userId) return;
		const r = await syncOutbox({ userId });
		if (r.stopped === "unauthorized") return;
		retryAt =
			r.retryAt ?? (r.stopped ? Date.now() + FALLBACK_RETRY_MS : undefined);
	} catch {
		retryAt = Date.now() + FALLBACK_RETRY_MS;
	} finally {
		set({ syncing: false });
		await refreshCount();
	}
	// Offline: the `online` event is the trigger, polling would only burn battery.
	if (retryAt && navigator.onLine)
		timer = setTimeout(
			() => void syncNow(),
			Math.max(retryAt - Date.now(), MIN_RETRY_MS),
		);
}

/** Wires app load, `online`, and tab-visible triggers once. */
let started = false;
export function startQueue(): void {
	if (started) return;
	started = true;
	const go = () => void syncNow();
	addEventListener("online", go);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") go();
	});
	go();
}
