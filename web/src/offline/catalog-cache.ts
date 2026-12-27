import { useSyncExternalStore } from "react";

/**
 * Read-only catalog cache (offline stage 2): the last successful GET
 * payloads for products, categories, payment methods, and customers, kept in
 * IndexedDB and served when the network is unreachable, so the cashier can
 * still pick products offline. Only dynamic-imported by the catalog query
 * functions (plus the order page, a lazy route), so it lands in the `offline`
 * chunk and never in initial JS.
 */
// ponytail: hand-rolled IndexedDB (~0.5 KB) instead of TanStack Query persist
// (not installed) or `idb`; the store is one keyed object store and the API
// surface needed here is get/put/clear. Swap for a persist client if generic
// query persistence is ever wanted.
// Keys (`products`, `product-{id}`, etc.) are intentionally not prefixed per user or permission:
// the whole store is cleared on logout/401 via `clearCatalogCache()` and guarded by `generation`
// against late writes. If multi-user offline switching is ever added, key entries by user id.
const DB = "pos-catalog";
const STORE = "catalog";

/** Cached data older than this gets a stale warning (docs/offline-mode.md S3: 24 h). */
export const CATALOG_STALE_MS = 24 * 60 * 60 * 1000;

type Entry<T> = { key: string; v: T; at: number };

let dbPromise: Promise<IDBDatabase> | undefined;
// In-memory mirror of each key's cache timestamp, for the age marker UI.
const ages = new Map<string, number>();
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
	listeners.add(cb);
	return () => {
		listeners.delete(cb);
	};
};
const setAge = (key: string, at: number) => {
	ages.set(key, at);
	for (const l of listeners) l();
};
// A live network success means the payload is fresh: drop any cache age so
// the age marker hides again (the stored entry keeps its own timestamp).
const clearAge = (key: string) => {
	if (ages.delete(key)) for (const l of listeners) l();
};

/** Timestamp (epoch ms) of the data behind `key`, or 0 when never cached this session. */
export const useCatalogCachedAt = (key: string) =>
	useSyncExternalStore(
		subscribe,
		() => ages.get(key) ?? 0,
		() => 0,
	);

// Bumped by clearCatalogCache: a request in flight at logout must not write its result back afterwards (#546).
let generation = 0;

const canStore = () => typeof indexedDB !== "undefined";

function open(): Promise<IDBDatabase> {
	dbPromise ??= new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () =>
			req.result.createObjectStore(STORE, { keyPath: "key" });
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	// A failed open (blocked store) must not poison later calls.
	dbPromise.catch(() => {
		dbPromise = undefined;
	});
	return dbPromise;
}

async function request<T>(
	mode: IDBTransactionMode,
	run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
	const store = (await open()).transaction(STORE, mode).objectStore(STORE);
	const req = run(store);
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function read<T>(key: string): Promise<Entry<T> | undefined> {
	if (!canStore()) return undefined;
	try {
		return await request<Entry<T> | undefined>(
			"readonly",
			(s) => s.get(key) as IDBRequest<Entry<T> | undefined>,
		);
	} catch {
		return undefined;
	}
}

async function write<T>(entry: Entry<T>): Promise<void> {
	if (!canStore()) return;
	try {
		await request("readwrite", (s) => s.put(entry));
	} catch {
		// Best-effort: quota or private mode must never break the live query.
	}
}

/** Last stored payload for `key` (no age marker, no staleness check), or undefined. */
export const readCatalog = async <T>(key: string) => (await read<T>(key))?.v;

/** Lowers the cached stock after an offline sale (display only; the server stays the source of truth). */
export async function adjustStock(
	items: { productId: string; quantity: number }[],
): Promise<void> {
	// Same guard as withCatalogCache: a clear between read and write must not resurrect entries (#577).
	const started = generation;
	const list = await read<{ products: { id: string; stock: number }[] }>(
		"products",
	);
	for (const i of items) {
		const p = list?.v.products.find((x) => x.id === i.productId);
		if (p) p.stock = Math.max(0, p.stock - i.quantity);
		const d = await read<{ stock?: number }>(`product-${i.productId}`);
		if (d) {
			d.v.stock = Math.max(0, (d.v.stock ?? 0) - i.quantity);
			if (started === generation) await write(d);
		}
	}
	if (list && started === generation) await write(list);
}

/** Drops every cached catalog entry (logout, docs/offline-mode.md security table). */
export async function clearCatalogCache(): Promise<void> {
	generation++;
	ages.clear();
	for (const l of listeners) l();
	if (!canStore()) return;
	try {
		await request("readwrite", (s) => s.clear());
	} catch {
		// Best-effort, same as write().
	}
}

/**
 * Runs `fn`; on success stores the payload. When `fn` fails without the
 * server answering (offline), the last stored payload is served instead.
 * A server answer (4xx/5xx, i.e. an axios error with a response) is never
 * masked with stale data. With `maxAgeMs`, an older stored payload is not served.
 */
export async function withCatalogCache<T>(
	key: string,
	fn: () => Promise<T>,
	maxAgeMs?: number,
	shouldStore: (v: T) => boolean = () => true,
): Promise<T> {
	const started = generation;
	try {
		const v = await fn();
		clearAge(key);
		if (started === generation && shouldStore(v))
			void write({ key, v, at: Date.now() });
		return v;
	} catch (e) {
		if ((e as { response?: unknown } | null)?.response) throw e;
		const hit = await read<T>(key);
		if (!hit) throw e;
		if (maxAgeMs !== undefined && Date.now() - hit.at > maxAgeMs) {
			// Expired copy (may hold a user): drop it instead of keeping it on the device.
			void request("readwrite", (s) => s.delete(key)).catch(() => {});
			throw e;
		}
		setAge(key, hit.at);
		return hit.v;
	}
}
