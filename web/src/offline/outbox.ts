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
/** A hung `indexedDB.open` (blocked or stuck storage) rejects after this, so guards toast instead of waiting forever. */
export const OPEN_TIMEOUT_MS = 3e3;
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
		let late = false;
		const t = setTimeout(() => {
			late = true;
			reject(new Error("IndexedDB open timeout"));
		}, OPEN_TIMEOUT_MS);
		req.onsuccess = () => {
			clearTimeout(t);
			const db = req.result;
			// Opened after the timeout already rejected: never cache or leak it.
			if (late) return db.close();
			// Safari may close the connection when backgrounded; never reuse a dead one.
			db.onclose = db.onversionchange = () => {
				db.close();
				dbPromise = undefined;
			};
			resolve(db);
		};
		req.onerror = () => {
			clearTimeout(t);
			reject(req.error);
		};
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
	// "strict": `oncomplete` must mean flushed to disk (Chrome defaults to relaxed).
	const tx = (await open()).transaction(
		STORE,
		mode,
		mode === "readwrite" ? { durability: "strict" } : undefined,
	);
	const done = new Promise<void>((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = tx.onabort = () => reject(tx.error);
	});
	done.catch(() => {});
	const out = await fn(tx.objectStore(STORE));
	await done;
	return out;
}

let persistP: Promise<boolean> | undefined;
/** Asked once per session, never awaited by enqueue (Firefox may prompt); a denial stays visible. */
const persist = () =>
	(persistP ??= (async () => {
		try {
			return (await navigator.storage.persist()) === true;
		} catch {
			return false;
		}
	})());

/** Copies only the known fields: nothing else (names, phones, credentials) reaches IndexedDB. */
function clean(i: EnqueueInput): Pick<OutboxEntry, "payload" | "snapshot"> {
	const p = i.payload;
	return {
		payload: {
			type: p.type,
			customerId: p.customerId,
			items: p.items.map((x) => ({
				productId: x.productId,
				quantity: x.quantity,
				optionIds: x.optionIds,
			})),
			paymentMethodId: p.paymentMethodId,
			cashReceived: p.cashReceived,
		},
		snapshot: {
			items: i.snapshot.items.map((x) => ({
				name: x.name,
				quantity: x.quantity,
				price: x.price,
			})),
			expectedTotal: i.snapshot.expectedTotal,
		},
	};
}

/**
 * Adds an entry in one transaction. Rejects with `OutboxLimitError` when the
 * queue holds 50 entries or the oldest is >= 23 h old. `persisted` resolves to
 * the `navigator.storage.persist()` answer (false = browser may evict the
 * data: warn the cashier); do not await it before showing the receipt.
 */
export async function enqueue(
	input: EnqueueInput,
	now = Date.now(),
): Promise<{ entry: OutboxEntry; persisted: Promise<boolean> }> {
	const entry: OutboxEntry = {
		localRef: input.localRef,
		userId: input.userId,
		...clean(input),
		clientOrderId: input.clientOrderId ?? crypto.randomUUID(),
		createdAtClient: input.createdAtClient ?? new Date(now).toISOString(),
		keys: { create: crypto.randomUUID(), pay: crypto.randomUUID() },
		state: "pending",
		attempts: 0,
		nextAttemptAt: 0,
	};
	await run("readwrite", async (s) => {
		if ((await wrap(s.count())) >= MAX_ENTRIES)
			throw new OutboxLimitError("full");
		const oldest = await wrap(s.index("by_created").openCursor());
		const age = oldest
			? now - Date.parse((oldest.value as OutboxEntry).createdAtClient)
			: 0;
		if (age >= MAX_AGE_MS) throw new OutboxLimitError("too_old");
		await wrap(s.add(entry));
	});
	return { entry, persisted: persist() };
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

type Guard = { blocking: number; kept: number };
const split = (all: OutboxEntry[], userId: string | undefined): Guard => {
	const blocking = all.filter(
		(e) => e.userId === userId && e.state !== "conflict",
	).length;
	return { blocking, kept: all.length - blocking };
};

/**
 * Logout / shift-close / 401 guard counts for one user. `blocking` = entries
 * sync will send (this user, not `conflict`); `kept` = entries it never sends
 * (`conflict`, other users): they stay in IndexedDB untouched until the
 * conflict screen and must not lock the device. Rejects when storage cannot
 * be read: logout and shift close fail closed (toast), they must not pass
 * with an unreadable queue.
 */
export const guardCounts = (userId: string | undefined): Promise<Guard> =>
	list().then((all) => split(all, userId));

/**
 * Logout guard in one transaction: the store is wiped only when it is
 * completely empty (nothing to lose); entries of other users or conflicts are
 * never deleted, they just do not block. Rejects like `guardCounts`.
 */
export const guardLogout = (userId: string | undefined): Promise<Guard> =>
	run("readwrite", async (s) => {
		const all = (await wrap(s.getAll())) as OutboxEntry[];
		if (!all.length) await wrap(s.clear());
		return split(all, userId);
	});
