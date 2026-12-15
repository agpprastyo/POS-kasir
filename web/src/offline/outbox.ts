import type { OrderCreate } from "@pos-kasir/shared";

/**
 * Offline checkout outbox (offline stage 3, docs/offline-mode.md): cash sales
 * queued in IndexedDB until the sync processor sends them. Pure module, only
 * ever loaded through dynamic `import()`, never from initial-bundle code.
 */
// ponytail: hand-rolled IndexedDB like catalog-cache (no `idb`); one store,
// a handful of operations. Swap for `idb` if the surface grows.
const DB = "pos-outbox";
const STORE = "outbox";

export const MAX_ENTRIES = 50;
/** Margin under the 24 h idempotency-key TTL and server `clientCreatedAt` limit. */
export const MAX_AGE_MS = 23 * 60 * 60 * 1000;

export type OutboxPayload = Omit<
	OrderCreate,
	"clientCreatedAt" | "clientOrderId"
> & { paymentMethodId: number; cashReceived: number };

export type OutboxError = { status: number; message: string; at: number };

export type OutboxEntry = {
	clientOrderId: string;
	localRef: string;
	userId: string;
	createdAtClient: string;
	payload: OutboxPayload;
	/** Receipt/conflict screen only; the server never trusts it. */
	snapshot: {
		items: { name: string; quantity: number; price: number }[];
		expectedTotal: number;
	};
	keys: { create: string; pay: string };
	serverOrderId?: string;
	serverOrderNumber?: string;
	serverNetTotal?: number;
	state: "pending" | "syncing" | "conflict";
	/** Epoch ms; a `syncing` entry past its lease counts as `pending` again. */
	leaseUntil?: number;
	attempts: number;
	nextAttemptAt: number;
	lastError?: OutboxError;
	conflict?: { reason: string; detail: string; at: number };
};

export type EnqueueInput = Pick<
	OutboxEntry,
	"localRef" | "userId" | "payload" | "snapshot"
> &
	Partial<Pick<OutboxEntry, "clientOrderId" | "createdAtClient">>;

export class OutboxLimitError extends Error {
	reason: "full" | "too_old";
	constructor(reason: "full" | "too_old") {
		super(`Outbox limit reached: ${reason}`);
		this.name = "OutboxLimitError";
		this.reason = reason;
	}
}

let dbPromise: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
	dbPromise ??= new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () =>
			req.result
				.createObjectStore(STORE, { keyPath: "clientOrderId" })
				.createIndex("by_created", "createdAtClient");
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	dbPromise.catch(() => {
		dbPromise = undefined;
	});
	return dbPromise;
}

const wrap = <T>(r: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
	});

/** Runs `fn` in one transaction and resolves after it commits. */
async function run<T>(
	mode: IDBTransactionMode,
	fn: (s: IDBObjectStore) => Promise<T>,
): Promise<T> {
	const tx = (await open()).transaction(STORE, mode);
	const done = new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = tx.onabort = () => reject(tx.error);
	});
	done.catch(() => {});
	const out = await fn(tx.objectStore(STORE));
	await done;
	return out;
}

/**
 * Adds an entry in one transaction. Rejects with `OutboxLimitError` when the
 * queue holds 50 entries or the oldest is >= 23 h old. `persisted` is the
 * `navigator.storage.persist()` answer, requested when the queue was empty
 * (false = browser may evict the data: warn the cashier).
 */
export async function enqueue(
	input: EnqueueInput,
	now = Date.now(),
): Promise<{ entry: OutboxEntry; persisted?: boolean }> {
	const entry: OutboxEntry = {
		...input,
		clientOrderId: input.clientOrderId ?? crypto.randomUUID(),
		createdAtClient: input.createdAtClient ?? new Date(now).toISOString(),
		keys: { create: crypto.randomUUID(), pay: crypto.randomUUID() },
		state: "pending",
		attempts: 0,
		nextAttemptAt: 0,
	};
	const wasEmpty = await run("readwrite", async (s) => {
		const count = await wrap(s.count());
		if (count >= MAX_ENTRIES) throw new OutboxLimitError("full");
		const oldest = await wrap(s.index("by_created").openCursor());
		const age = oldest
			? now - Date.parse((oldest.value as OutboxEntry).createdAtClient)
			: 0;
		if (age >= MAX_AGE_MS) throw new OutboxLimitError("too_old");
		await wrap(s.add(entry));
		return count === 0;
	});
	if (!wasEmpty) return { entry };
	try {
		return { entry, persisted: await navigator.storage.persist() };
	} catch {
		return { entry, persisted: false };
	}
}

/** All entries ordered by `createdAtClient`. */
export const list = (): Promise<OutboxEntry[]> =>
	run("readonly", (s) => wrap(s.index("by_created").getAll()));

/**
 * Read-modify-write in one transaction. `fn` returns the new entry, or
 * undefined to leave it untouched. Resolves with the stored entry, or
 * undefined when missing or untouched.
 */
export const update = (
	clientOrderId: string,
	fn: (e: OutboxEntry) => OutboxEntry | undefined,
): Promise<OutboxEntry | undefined> =>
	run("readwrite", async (s) => {
		const cur = (await wrap(s.get(clientOrderId))) as OutboxEntry | undefined;
		const next = cur && fn(cur);
		if (next) await wrap(s.put(next));
		return next;
	});

export const remove = (clientOrderId: string): Promise<void> =>
	run("readwrite", async (s) => {
		await wrap(s.delete(clientOrderId));
	});
