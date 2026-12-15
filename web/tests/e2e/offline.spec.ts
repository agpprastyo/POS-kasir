import { mockApi } from "./support/mock-api";
import { expect, type Page, test } from "./support/test";

/** Catalog GETs unreachable, as when the network is down (registered after mockApi so it wins). */
async function abortCatalog(page: Page) {
	for (const p of ["products", "categories", "payment-methods", "customers"])
		await page.route(`**/api/v1/${p}*`, (route) =>
			route.abort("internetdisconnected"),
		);
}

/** Waits until the service worker controls this page with the shell precached. */
async function waitForShell(page: Page) {
	await page.evaluate(() => navigator.serviceWorker.ready);
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const names = await caches.keys();
				if (!names.length) return false;
				const keys = await (await caches.open(names[0])).keys();
				return keys.some((r) => new URL(r.url).pathname === "/");
			}),
		)
		.toBe(true);
	await expect
		.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
		.toBe(true);
}

/** Keys currently in the on-device catalog cache (#317). */
async function catalogKeys(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const db: IDBDatabase = await new Promise((resolve, reject) => {
			const r = indexedDB.open("pos-catalog", 1);
			r.onsuccess = () => resolve(r.result);
			r.onerror = () => reject(r.error);
		});
		const keys: string[] = await new Promise((resolve, reject) => {
			const q = db
				.transaction("catalog", "readonly")
				.objectStore("catalog")
				.getAllKeys();
			q.onsuccess = () => resolve(q.result as string[]);
			q.onerror = () => reject(q.error);
		});
		db.close();
		return keys;
	});
}

test.describe("Offline app shell", () => {
	test("OFFL-P01 reload while offline still shows the app shell with the offline indicator", async ({
		page,
		context,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.locator("#root")).not.toBeEmpty();
		await expect(page.locator("[data-offline-indicator]")).toHaveCount(0);
		await page.evaluate(() => navigator.serviceWorker.ready);
		await expect
			.poll(() => page.evaluate(() => caches.keys().then((k) => k.length)))
			.toBeGreaterThan(0);

		await context.setOffline(true);
		await page.route("**/api/**", (route) =>
			route.abort("internetdisconnected"),
		);
		await page.reload();

		await expect(page.locator("#root")).not.toBeEmpty();
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
		await expect(page.getByRole("status")).toHaveText("Offline");
		// OFFL-N01: live-data page explains the problem instead of a blank screen
		await expect(
			page
				.getByRole("paragraph")
				.filter({ hasText: "Halaman ini butuh koneksi" }),
		).toBeVisible();
	});

	test("OFFL-N02 /api requests are never served from the service worker cache", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await page.evaluate(() => navigator.serviceWorker.ready);
		const cached = await page.evaluate(async () => {
			const urls: string[] = [];
			for (const k of await caches.keys())
				for (const r of await (await caches.open(k)).keys())
					urls.push(new URL(r.url).pathname);
			return urls;
		});
		expect(cached.length).toBeGreaterThan(0);
		expect(cached.filter((p) => p.startsWith("/api/"))).toEqual([]);
	});

	test("OFFL-P02 catalog cached online is shown offline with the data-age marker", async ({
		page,
		context,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await waitForShell(page);
		// Open the payment dialog once so payment methods are fetched (and cached).
		await page
			.locator("div.cursor-pointer")
			.filter({ hasText: "Kopi Susu" })
			.click();
		await page.getByRole("button", { name: /^Bayar/ }).click();
		await expect(page.getByRole("dialog")).toBeVisible();
		await page.keyboard.press("Escape");
		// The whole catalog (not just products) landed in the on-device cache.
		await expect
			.poll(async () => (await catalogKeys(page)).sort())
			.toEqual(["customers", "payment-methods", "products"]);

		await context.setOffline(true);
		await abortCatalog(page);
		await page.reload();

		await expect(page.getByText("Kopi Susu")).toBeVisible();
		const marker = page.locator("[data-catalog-age='cached']");
		await expect(marker).toBeVisible();
		await expect(marker).toContainText("Data per ");
		await expect(page.locator("[data-catalog-empty]")).toHaveCount(0);
	});

	test("OFFL-N05 catalog data older than 24 h shows the stale warning offline", async ({
		page,
		context,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await waitForShell(page);
		await expect
			.poll(async () => (await catalogKeys(page)).includes("products"))
			.toBe(true);
		// Age the cached products entry past the 24 h stale limit.
		await page.evaluate(async () => {
			const db: IDBDatabase = await new Promise((resolve, reject) => {
				const r = indexedDB.open("pos-catalog", 1);
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			const store = db
				.transaction("catalog", "readwrite")
				.objectStore("catalog");
			const entry = (await new Promise((resolve, reject) => {
				const q = store.get("products");
				q.onsuccess = () => resolve(q.result);
				q.onerror = () => reject(q.error);
			})) as { key: string; v: unknown; at: number };
			await new Promise<void>((resolve, reject) => {
				const q = store.put({
					...entry,
					at: Date.now() - 25 * 60 * 60 * 1000,
				});
				q.onsuccess = () => resolve();
				q.onerror = () => reject(q.error);
			});
			db.close();
		});

		await context.setOffline(true);
		await abortCatalog(page);
		await page.reload();

		await expect(page.getByText("Kopi Susu")).toBeVisible();
		const marker = page.locator("[data-catalog-age='stale']");
		await expect(marker).toBeVisible();
		await expect(marker).toContainText("Data lama per ");
	});

	test("OFFL-N04 empty catalog cache (never online) shows a clear message", async ({
		page,
		context,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await abortCatalog(page);
		await page.goto("/id/order");
		await waitForShell(page);

		await context.setOffline(true);
		await page.reload();

		const empty = page.locator("[data-catalog-empty]");
		await expect(empty).toBeVisible();
		await expect(empty).toContainText("Belum ada katalog tersimpan");
		await expect(page.getByText("Kopi Susu")).toHaveCount(0);
		await expect(page.locator("[data-catalog-age]")).toHaveCount(0);
	});

	test("OFFL-N03 /sw.js is served at the root and the cache is named per build", async ({
		request,
	}) => {
		const res = await request.get("/sw.js");
		expect(res.ok()).toBe(true);
		expect(await res.text()).toMatch(/pos-shell-[0-9a-f]{10}/);
	});
});
