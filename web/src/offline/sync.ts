import { createHttp, type Http, type HttpError } from "../lib/api/http";
import { list, type OutboxEntry, remove, update } from "./outbox";

/**
 * Sequential outbox processor (docs/offline-mode.md "Alur sinkron"): per
 * entry create -> compare total -> pay. Never auto-pays a price mismatch.
 * Dynamic-import only, like outbox.ts.
 */
export const BACKOFF_MS = [2e3, 5e3, 15e3, 6e4, 3e5];
/** Multi-tab/crash guard only; the server's idempotency keys are the real safety. */
export const LEASE_MS = 2 * 60 * 1000;

export type SyncResult = {
	synced: number;
	conflicts: number;
	/** Why the run ended early; undefined = every due entry was processed. */
	stopped?: "offline" | "unauthorized" | "retry";
	/** Earliest `nextAttemptAt` among pending entries, for the caller's timer. */
	retryAt?: number;
};

export type SyncOptions = {
	/** Session owner; entries of other users are skipped. */
	userId: string;
	http?: Pick<Http, "get" | "post">;
	now?: () => number;
};

// No 401 redirect (unlike axiosInstance): a dead session must keep the queue.
const defaultHttp = createHttp(import.meta.env.VITE_API_BASE || "/api/v1");

type Body = { message?: string; data?: Record<string, unknown> };
const statusOf = (e: unknown) => (e as HttpError).response?.status;
const messageOf = (e: unknown) =>
	((e as HttpError<Body>).response?.data?.message as string | undefined) ??
	(e as Error).message;

class Conflict extends Error {
	constructor(
		public reason: string,
		public detail: string,
	) {
		super(reason);
	}
}

let running: Promise<SyncResult> | undefined;

/** One run at a time per tab; concurrent calls share the running promise. */
export function syncOutbox(opts: SyncOptions): Promise<SyncResult> {
	running ??= run(opts).finally(() => {
		running = undefined;
	});
	return running;
}

async function run(opts: SyncOptions): Promise<SyncResult> {
	const http = opts.http ?? defaultHttp;
	const now = opts.now ?? Date.now;
	const result: SyncResult = { synced: 0, conflicts: 0 };

	const due = (await list()).filter(
		(e) =>
			e.state !== "conflict" &&
			e.userId === opts.userId &&
			e.nextAttemptAt <= now(),
	);
	if (due.length) {
		// navigator.onLine lies behind captive portals: probe with an existing GET.
		try {
			await http.get("/payment-methods");
		} catch (e) {
			result.stopped = statusOf(e) === 401 ? "unauthorized" : "offline";
			return result;
		}
	}

	for (const queued of due) {
		const t = now();
		const entry = await update(queued.clientOrderId, (e) =>
			e.state === "conflict" ||
			e.userId !== opts.userId ||
			e.nextAttemptAt > t ||
			(e.state === "syncing" && (e.leaseUntil ?? 0) > t)
				? undefined
				: { ...e, state: "syncing", leaseUntil: t + LEASE_MS },
		);
		if (!entry) continue;
		try {
			await process(entry, http);
			await remove(entry.clientOrderId);
			result.synced++;
		} catch (e) {
			const status = statusOf(e);
			if (status === 401) {
				await release(entry.clientOrderId);
				result.stopped = "unauthorized";
				break;
			}
			const retryable =
				!(e instanceof Conflict) &&
				(status === undefined ||
					status >= 500 ||
					status === 408 ||
					status === 429);
			if (retryable) {
				await retry(entry.clientOrderId, status ?? 0, messageOf(e), now());
				result.stopped = status === undefined ? "offline" : "retry";
				break;
			}
			const c =
				e instanceof Conflict
					? e
					: new Conflict(
							status === 422 ? "invalid_data" : "rejected",
							messageOf(e),
						);
			await update(entry.clientOrderId, (cur) => ({
				...cur,
				state: "conflict",
				leaseUntil: undefined,
				conflict: { reason: c.reason, detail: c.detail, at: now() },
			}));
			result.conflicts++;
		}
	}

	const next = (await list())
		.filter((e) => e.state === "pending" && e.userId === opts.userId)
		.map((e) => e.nextAttemptAt);
	if (next.length) result.retryAt = Math.min(...next);
	return result;
}

async function process(
	entry: OutboxEntry,
	http: Pick<Http, "get" | "post">,
): Promise<void> {
	let e = entry;
	if (!e.serverOrderId) {
		const { type, customerId, items } = e.payload;
		const res = await http.post(
			"/orders",
			{
				type,
				customerId,
				items,
				clientCreatedAt: e.createdAtClient,
				clientOrderId: e.clientOrderId,
			},
			{ headers: { "Idempotency-Key": e.keys.create } },
		);
		const d = (res.data as Body | undefined)?.data ?? {};
		const saved = await update(e.clientOrderId, (cur) => ({
			...cur,
			serverOrderId: d.id as string,
			serverOrderNumber: d.orderNumber as string,
			serverNetTotal: d.netTotal as number,
		}));
		if (!saved) return;
		e = saved;
	}
	if (e.serverNetTotal !== e.snapshot.expectedTotal)
		throw new Conflict(
			"price_changed",
			`expected ${e.snapshot.expectedTotal}, server ${e.serverNetTotal}`,
		);
	const { paymentMethodId, cashReceived } = e.payload;
	try {
		await http.post(
			`/orders/${encodeURIComponent(e.serverOrderId as string)}/pay/manual`,
			{ paymentMethodId, cashReceived },
			{ headers: { "Idempotency-Key": e.keys.pay } },
		);
	} catch (err) {
		// Pay key expired after a successful pay: layer 3 of the idempotency design.
		if (statusOf(err) !== 400 || !/status 'paid'/.test(messageOf(err)))
			throw err;
		const res = await http.get(
			`/orders/${encodeURIComponent(e.serverOrderId as string)}`,
		);
		const o = (res.data as Body | undefined)?.data ?? {};
		if (
			o.status !== "paid" ||
			o.paymentMethodId !== paymentMethodId ||
			o.cashReceived !== cashReceived
		)
			throw new Conflict("pay_mismatch", `server order is ${o.status}`);
	}
}

const release = (id: string) =>
	update(id, (e) => ({ ...e, state: "pending", leaseUntil: undefined }));

const retry = (id: string, status: number, message: string, at: number) =>
	update(id, (e) => {
		const attempts = e.attempts + 1;
		return {
			...e,
			state: "pending",
			leaseUntil: undefined,
			attempts,
			nextAttemptAt: at + BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length) - 1],
			lastError: { status, message, at },
		};
	});
