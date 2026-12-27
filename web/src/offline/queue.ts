import { useSyncExternalStore } from "react";
import { authHttp, loginPath } from "../lib/api/client";
import type { HttpError } from "../lib/api/http";
import { meQueryOptions } from "../lib/api/query/auth";
import i18n from "../lib/i18n";
import { getQueryClient } from "../lib/queryClient";
import { toast } from "../lib/toast";
import { guardCounts, list } from "./outbox";
import { syncOutbox } from "./sync";

/**
 * Outbox status store and sync triggers (docs/offline-mode.md "Alur sinkron"):
 * queue count for the shell indicator, single-flight `syncNow`, a retry timer,
 * and the `online` / tab-visible / app-load triggers. Dynamic-import only.
 */
export type QueueState = {
	count: number;
	conflictCount: number;
	syncing: boolean;
};

/** Shortest and fallback delay before a retry when the processor gave no hint. */
export const MIN_RETRY_MS = 2e3;
export const FALLBACK_RETRY_MS = 15e3;
/** get-session deadline: a blackholed network must not wedge `inflight` (sync.ts guards its own requests). */
export const SESSION_TIMEOUT_MS = 10e3;

let state: QueueState = { count: 0, conflictCount: 0, syncing: false };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
	listeners.add(cb);
	return () => {
		listeners.delete(cb);
	};
};
const set = (next: Partial<QueueState>) => {
	const merged = { ...state, ...next };
	if (
		merged.count === state.count &&
		merged.conflictCount === state.conflictCount &&
		merged.syncing === state.syncing
	)
		return;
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
	let conflictCount = 0;
	try {
		const entries = await list();
		count = entries.length;
		conflictCount = entries.filter((e) => e.state === "conflict").length;
	} catch {
		// Private mode or blocked storage: nothing queued that we can see.
	}
	set({ count, conflictCount });
	return count;
}

/** Reads every conflict entry currently waiting for manual review. */
export const listConflicts = async () =>
	(await list()).filter((e) => e.state === "conflict");

/** Moves a conflict entry back to pending so the next sync retries it. */
export async function retryConflict(clientOrderId: string): Promise<void> {
	const { update } = await import("./outbox");
	await update(clientOrderId, (e) =>
		e.state === "conflict"
			? {
					...e,
					state: "pending",
					conflict: undefined,
					leaseUntil: undefined,
					attempts: 0,
					nextAttemptAt: 0,
				}
			: undefined,
	);
	await refreshCount();
	void syncNow(true);
}

/** Deletes a conflict entry from the local outbox (caller enforces order.cancel permission). */
export async function removeConflict(clientOrderId: string): Promise<void> {
	const { remove } = await import("./outbox");
	await remove(clientOrderId);
	await refreshCount();
}

/** Session user of this tab: the `me` query keeps its data after the 401, no sync run needed. */
const liveUserId = () =>
	getQueryClient()?.getQueryData<{ id: string }>(meQueryOptions().queryKey)?.id;

/**
 * Session died (401) while the signed-in user has sales the sync will send:
 * keep the page and the queue, ask for a re-login instead of redirecting.
 * False = nothing of theirs queued (conflicts and other users' entries do not
 * count), the caller may redirect as before.
 */
export async function promptRelogin(userId = liveUserId()): Promise<boolean> {
	// Fails open: the redirect keeps the queue, and an unreadable store cannot sync anyway.
	const { blocking: count } = await guardCounts(userId).catch(() => ({
		blocking: 0,
	}));
	if (!count) return false;
	toast.error(i18n.t("offline.relogin", { count }), {
		id: "relogin",
		duration: 15e3,
		action: {
			label: i18n.t("auth.sign_in"),
			onClick: () => {
				location.href = loginPath();
			},
		},
	});
	return true;
}

let forbiddenWarnedKey: string | undefined;

/** 403 (pos.use removed or deactivated): entries stay queued, user is told once per state change, no retry timer. */
async function warnForbidden(userId: string) {
	const { blocking: count } = await guardCounts(userId).catch(() => ({
		blocking: 0,
	}));
	const key = `${userId}:${count}`;
	if (forbiddenWarnedKey === key) return;
	forbiddenWarnedKey = key;
	toast.error(i18n.t("offline.forbidden", { count }), {
		id: "sync-forbidden",
		duration: 15e3,
	});
}

let timer: ReturnType<typeof setTimeout> | undefined;
let inflight: Promise<void> | undefined;

/** Signed-in user id, or undefined without a session. Not the redirecting `http` client: a dead session must not redirect, the queue stays. */
async function sessionUserId(): Promise<string | undefined> {
	const ctl = new AbortController();
	const t = setTimeout(() => ctl.abort(), SESSION_TIMEOUT_MS);
	try {
		const res = await authHttp.get("/get-session", {
			signal: ctl.signal,
		});
		return res.data?.user?.id as string | undefined;
	} finally {
		clearTimeout(t);
	}
}

/**
 * Sends due entries of the signed-in user. One run per tab (concurrent calls
 * share it); the server idempotency keys stay the real duplicate guard.
 * `force` (manual button) ignores backoff. Failures keep every entry and arm
 * a retry timer; a dead session (401) does not.
 */
export const syncNow = (force = false): Promise<void> =>
	(inflight ??= run(force).finally(() => {
		inflight = undefined;
	}));

async function run(force: boolean): Promise<void> {
	clearTimeout(timer);
	if (!(await refreshCount())) return;
	set({ syncing: true });
	let retryAt: number | undefined;
	let userId: string | undefined;
	try {
		userId = await sessionUserId();
		if (!userId) return;
		const r = await syncOutbox({
			userId,
			force,
			sessionStillValid: async () => (await sessionUserId()) === userId,
		});
		if (r.stopped === "unauthorized") return void (await promptRelogin(userId));
		if (r.stopped === "forbidden") return void (await warnForbidden(userId));
		forbiddenWarnedKey = undefined;
		retryAt =
			r.retryAt ?? (r.stopped ? Date.now() + FALLBACK_RETRY_MS : undefined);
	} catch (e) {
		if ((e as HttpError).response?.status === 401)
			return void (await promptRelogin(userId));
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
