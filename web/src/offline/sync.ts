import { BASE_PATH } from "../lib/api/client";
import {
	type Cfg,
	createHttp,
	type Http,
	type HttpError,
} from "../lib/api/http";
import { list, type OutboxEntry, remove, update } from "./outbox";

/**
 * Sequential outbox processor (docs/offline-mode.md "Alur sinkron"): per
 * entry create -> compare total -> pay. Never auto-pays a price mismatch.
 * Dynamic-import only, like outbox.ts.
 */
export const BACKOFF_MS = [2e3, 5e3, 15e3, 6e4, 3e5];
/** Multi-tab/crash guard only; the server's idempotency keys are the real safety. */
export const LEASE_MS = 2 * 60 * 1000;
/** Per request; must stay well under LEASE_MS so a hung fetch cannot outlive its claim. */
export const REQUEST_TIMEOUT_MS = 30 * 1000;
/** After this many failed attempts a reachable-but-failing entry without a server order becomes a conflict. */
export const MAX_ATTEMPTS = 10;

export type SyncResult = {
	synced: number;
	conflicts: number;
	/** Why the run ended early; undefined = every due entry was processed. */
	stopped?: "offline" | "unauthorized" | "forbidden";
	/** Earliest `nextAttemptAt` among pending entries, for the caller's timer. */
	retryAt?: number;
};

export type SyncOptions = {
	/** Session owner; entries of other users are skipped. */
	userId: string;
	http?: Pick<Http, "get" | "post">;
	now?: () => number;
	timeoutMs?: number;
	/** Manual retry: ignore backoff (`nextAttemptAt`); leases and other guards stay. */
	force?: boolean;
	/** Asked before every entry after the first; false (user switched) stops the run, a throw counts as offline (401: unauthorized). */
	sessionStillValid?: () => Promise<boolean>;
};

// No 401 redirect (unlike the `http` client): a dead session must keep the queue.
const defaultHttp = createHttp(BASE_PATH);

type Body = { message?: string; data?: Record<string, unknown> };
const statusOf = (e: unknown) => (e as HttpError).response?.status;
const messageOf = (e: unknown) =>
	((e as HttpError<Body>).response?.data?.message as string | undefined) ??
	(e as Error).message;

const stopOf = (e: unknown) =>
	statusOf(e) === 401
		? "unauthorized"
		: statusOf(e) === 403
			? "forbidden"
			: "offline";

/** Server answered 2xx with something unexpected (captive portal HTML): retry, never a conflict. */
class Retryable extends Error {}

const isRetryable = (e: unknown) => {
	if (e instanceof Retryable) return true;
	const status = statusOf(e);
	return (
		status === undefined ||
		status >= 500 ||
		status === 408 ||
		status === 429 ||
		// Idempotency middleware: a duplicate is still in flight (or a crashed claim, up to 60 s).
		(status === 409 && /request in progress/i.test(messageOf(e)))
	);
};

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

type Client = Pick<Http, "get" | "post">;

/**
 * Every request gets a deadline (abort signal for the real client, a race for
 * anything else) so a blackholed network cannot wedge `running` forever.
 */
function withTimeout(http: Client, ms: number): Client {
	const guard = <T>(call: (cfg: Cfg) => Promise<T>, cfg?: Cfg) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const dead = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error("Request timed out")), ms);
		});
		return Promise.race([
			call({ ...cfg, signal: AbortSignal.timeout(ms) }),
			dead,
		]).finally(() => clearTimeout(timer));
	};
	return {
		get: (url, cfg) => guard((c) => http.get(url, c), cfg),
		post: (url, body, cfg) => guard((c) => http.post(url, body, c), cfg),
	} as Client;
}

async function run(opts: SyncOptions): Promise<SyncResult> {
	const http = withTimeout(
		opts.http ?? defaultHttp,
		opts.timeoutMs ?? REQUEST_TIMEOUT_MS,
	);
	const now = opts.now ?? Date.now;
	const result: SyncResult = { synced: 0, conflicts: 0 };

	const due = (await list()).filter(
		(e) =>
			e.state !== "conflict" &&
			e.userId === opts.userId &&
			(opts.force || e.nextAttemptAt <= now()),
	);
	if (due.length) {
		// navigator.onLine lies behind captive portals: probe with an existing GET
		// and require its JSON shape (a portal answers 200 HTML).
		try {
			const res = await http.get("/payment-methods");
			if (!Array.isArray((res.data as Body | undefined)?.data))
				throw new Retryable("Unexpected probe response");
		} catch (e) {
			result.stopped = stopOf(e);
			return result;
		}
	}

	for (const [i, queued] of due.entries()) {
		if (i > 0 && opts.sessionStillValid) {
			try {
				if (!(await opts.sessionStillValid())) {
					result.stopped = "unauthorized";
					break;
				}
			} catch (e) {
				result.stopped = stopOf(e);
				break;
			}
		}
		const t = now();
		const entry = await update(queued.clientOrderId, (e) =>
			e.state === "conflict" ||
			e.userId !== opts.userId ||
			(!opts.force && e.nextAttemptAt > t) ||
			(e.state === "syncing" && (e.leaseUntil ?? 0) > t)
				? undefined
				: { ...e, state: "syncing", leaseUntil: t + LEASE_MS },
		);
		if (!entry) continue;
		try {
			const done = await process(entry, http);
			await remove(entry.clientOrderId);
			if (done) result.synced++;
		} catch (e) {
			const status = statusOf(e);
			if (status === 401 || status === 403) {
				// 403: pos.use removed or user deactivated; keep the entry, it is not a bad sale.
				await release(entry.clientOrderId);
				result.stopped = status === 401 ? "unauthorized" : "forbidden";
				break;
			}
			let c: Conflict;
			if (e instanceof Conflict) c = e;
			else if (isRetryable(e)) {
				const answered = status !== undefined || e instanceof Retryable;
				// Re-read: create may have saved `serverOrderId` during this very run.
				// An entry with a server order is never capped (docs: never discardable).
				const hasOrder = (await list()).some(
					(x) => x.clientOrderId === entry.clientOrderId && x.serverOrderId,
				);
				if (!answered || hasOrder || entry.attempts + 1 < MAX_ATTEMPTS) {
					await retry(entry.clientOrderId, status ?? 0, messageOf(e), now());
					// No answer at all = network down: stop. A server error on one
					// entry must not block the rest of the queue.
					if (!answered) {
						result.stopped = "offline";
						break;
					}
					continue;
				}
				c = new Conflict("server_error", messageOf(e));
			} else
				c = new Conflict(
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

	// Timer hint: pending backoffs, and leases of entries another tab holds.
	const next = (await list())
		.filter((e) => e.userId === opts.userId)
		.flatMap((e) =>
			e.state === "pending"
				? [e.nextAttemptAt]
				: e.state === "syncing" && e.leaseUntil
					? [e.leaseUntil]
					: [],
		);
	if (next.length) result.retryAt = Math.min(...next);
	return result;
}

const unexpected = (what: string) =>
	new Retryable(`Unexpected ${what} response`);

/** Resolves false when another tab removed the entry meanwhile (nothing to count). */
async function process(entry: OutboxEntry, http: Client): Promise<boolean> {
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
		const d = (res.data as Body | undefined)?.data;
		if (typeof d?.id !== "string" || !d.id || !Number.isInteger(d.netTotal))
			throw unexpected("create");
		const saved = await update(e.clientOrderId, (cur) => ({
			...cur,
			serverOrderId: d.id as string,
			serverOrderNumber: d.orderNumber as string,
			serverNetTotal: d.netTotal as number,
		}));
		if (!saved) return false;
		e = saved;
	}
	if (e.serverNetTotal !== e.snapshot.expectedTotal)
		throw new Conflict(
			"price_changed",
			`expected ${e.snapshot.expectedTotal}, server ${e.serverNetTotal}`,
		);
	const { paymentMethodId, cashReceived } = e.payload;
	const url = `/orders/${encodeURIComponent(e.serverOrderId as string)}`;
	try {
		const res = await http.post(
			`${url}/pay/manual`,
			{ paymentMethodId, cashReceived },
			{ headers: { "Idempotency-Key": e.keys.pay } },
		);
		// A 2xx that is not a paid order (portal HTML) must not delete the sale.
		if ((res.data as Body | undefined)?.data?.status !== "paid")
			throw unexpected("pay");
	} catch (err) {
		// Coupled to the API message in api/src/routes/orders.ts (pay status guard).
		// Pay key expired after a successful pay: layer 3 of the idempotency design.
		if (statusOf(err) !== 400 || !/status 'paid'/.test(messageOf(err)))
			throw err;
		const o = (await http.get(url)).data as Body | undefined;
		if (typeof o?.data?.status !== "string") throw unexpected("order");
		if (
			o.data.status !== "paid" ||
			o.data.paymentMethodId !== paymentMethodId ||
			o.data.cashReceived !== cashReceived
		)
			throw new Conflict("pay_mismatch", `server order is ${o.data.status}`);
	}
	return true;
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
