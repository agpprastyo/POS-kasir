// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Minimal in-memory IndexedDB: only open/get/put/clear, the surface used by
// catalog-cache. Requests complete on a microtask like the real API.
function installFakeIdb() {
	const store = new Map<string, unknown>();
	type Req = {
		result: unknown;
		onsuccess: (() => void) | null;
		onerror: (() => void) | null;
		onupgradeneeded: (() => void) | null;
	};
	const req = (result: unknown): Req => {
		const r: Req = {
			result,
			onsuccess: null,
			onerror: null,
			onupgradeneeded: null,
		};
		queueMicrotask(() => r.onsuccess?.());
		return r;
	};
	const db = {
		createObjectStore: () => ({}),
		transaction: () => ({
			objectStore: () => ({
				get: (k: string) => req(store.get(k)),
				put: (v: { key: string }) => {
					store.set(v.key, v);
					return req(v.key);
				},
				clear: () => {
					store.clear();
					return req(undefined);
				},
			}),
		}),
	};
	vi.stubGlobal("indexedDB", {
		open: () => {
			const r: Req = {
				result: db,
				onsuccess: null,
				onerror: null,
				onupgradeneeded: null,
			};
			queueMicrotask(() => {
				r.onupgradeneeded?.();
				r.onsuccess?.();
			});
			return r;
		},
	});
	return store;
}

const load = async () => {
	vi.resetModules();
	return import("@/offline/catalog-cache");
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("catalog cache (offline stage 2)", () => {
	it("PNTC: OFFL-P02 serves the last payload when the network is unreachable", async () => {
		installFakeIdb();
		const { withCatalogCache } = await load();
		const rows = [{ id: "p-1", name: "Kopi Susu" }];
		await expect(withCatalogCache("products", async () => rows)).resolves.toBe(
			rows,
		);

		const offline = () => Promise.reject(new Error("Network Error"));
		await expect(withCatalogCache("products", offline)).resolves.toEqual(rows);
	});

	it("PNTC: OFFL-N04 rethrows when the cache is empty (never online)", async () => {
		installFakeIdb();
		const { withCatalogCache } = await load();
		const err = new Error("Network Error");
		await expect(
			withCatalogCache("products", () => Promise.reject(err)),
		).rejects.toBe(err);
	});

	it("PNTC: OFFL-N05 server answers are never masked with cached data", async () => {
		installFakeIdb();
		const { withCatalogCache } = await load();
		await withCatalogCache("products", async () => ["stale"]);
		const err = { response: { status: 500 } };
		await expect(
			withCatalogCache("products", () => Promise.reject(err)),
		).rejects.toBe(err);
	});

	it("exposes the cache timestamp only while serving from cache, and clears it", async () => {
		const store = installFakeIdb();
		const { withCatalogCache, clearCatalogCache, useCatalogCachedAt } =
			await load();
		const before = Date.now();
		await withCatalogCache("products", async () => ["x"]);
		// write() is fire-and-forget from the caller's side; flush microtasks.
		await vi.waitFor(() =>
			expect(
				(store.get("products") as { at: number }).at,
			).toBeGreaterThanOrEqual(before),
		);

		const { result } = renderHook(() => useCatalogCachedAt("products"));
		// Fresh network data carries no cache age...
		expect(result.current).toBe(0);
		// ...until a payload is actually served from the cache.
		await withCatalogCache("products", () =>
			Promise.reject(new Error("Network Error")),
		);
		expect(result.current).toBeGreaterThanOrEqual(before);

		await clearCatalogCache();
		expect(store.has("products")).toBe(false);
		expect(result.current).toBe(0);
	});
});

describe("clear wins over a request in flight (issue 546)", () => {
	it("PNTC: OFFL-N21 a result that resolves after clearCatalogCache is not written back", async () => {
		const store = installFakeIdb();
		const { withCatalogCache, clearCatalogCache } = await load();
		let resolve!: (v: string) => void;
		const inflight = withCatalogCache(
			"session",
			() => new Promise<string>((r) => (resolve = r)),
		);
		await clearCatalogCache();
		resolve("late");
		// The caller still gets its data; only the stored copy is dropped.
		await expect(inflight).resolves.toBe("late");
		await new Promise((r) => setTimeout(r, 0));
		expect(store.has("session")).toBe(false);

		// A request started after the clear stores normally.
		await withCatalogCache("session", async () => "fresh");
		await vi.waitFor(() => expect(store.has("session")).toBe(true));
	});
});

describe("adjustStock (issue 577)", () => {
	const seed = (store: Map<string, unknown>) => {
		const at = Date.now();
		store.set("products", {
			key: "products",
			at,
			v: { products: [{ id: "p1", stock: 5 }] },
		});
		store.set("product-p1", { key: "product-p1", at, v: { stock: 5 } });
	};
	const stock = (store: Map<string, unknown>, k: string) =>
		(store.get(k) as { v: { stock?: number; products?: { stock: number }[] } })
			.v;

	it("PNTC: OFFL-P10 lowers the cached stock of the list and the detail, never below 0", async () => {
		const store = installFakeIdb();
		const { adjustStock } = await load();
		seed(store);
		await adjustStock([{ productId: "p1", quantity: 2 }]);
		expect(stock(store, "product-p1").stock).toBe(3);
		expect(stock(store, "products").products?.[0].stock).toBe(3);
		await adjustStock([{ productId: "p1", quantity: 9 }]);
		expect(stock(store, "product-p1").stock).toBe(0);
	});

	it("PNTC: OFFL-N23 a clearCatalogCache between read and write is not undone", async () => {
		const store = installFakeIdb();
		const { adjustStock, clearCatalogCache } = await load();
		seed(store);
		const sale = adjustStock([{ productId: "p1", quantity: 2 }]);
		await clearCatalogCache();
		await sale;
		await new Promise((r) => setTimeout(r, 0));
		expect(store.size).toBe(0);
	});
});
