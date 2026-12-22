import type { BrowserContext, Route } from "@playwright/test";
import { mockApi, USERS } from "./support/mock-api";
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

/** Catalog cache keys after an online cashier visit with one product opened (session and shift included, #498). */
const CATALOG_KEYS = [
	"customers-recent",
	"payment-methods",
	"product-p-1",
	"products",
	"session",
	"shift-current",
];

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

/** Writes one cash sale straight into the on-device outbox (what part 2b's checkout will enqueue). */
async function seedOutbox(
	page: Page,
	clientOrderId: string,
	over: Record<string, unknown> = {},
) {
	await page.evaluate(
		async ([id, over]) => {
			const db: IDBDatabase = await new Promise((resolve, reject) => {
				const r = indexedDB.open("pos-outbox", 1);
				r.onupgradeneeded = () =>
					r.result
						.createObjectStore("outbox", { keyPath: "clientOrderId" })
						.createIndex("by_created", "createdAtClient");
				r.onsuccess = () => resolve(r.result);
				r.onerror = () => reject(r.error);
			});
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction("outbox", "readwrite");
				tx.objectStore("outbox").put({
					clientOrderId: id,
					localRef: "OFF-0001",
					userId: "u-cashier",
					createdAtClient: new Date(Date.now() - 60_000).toISOString(),
					payload: {
						type: "dine_in",
						items: [{ productId: "p-1", quantity: 1 }],
						paymentMethodId: 1,
						cashReceived: 20000,
					},
					snapshot: { items: [], expectedTotal: 15000 },
					keys: { create: crypto.randomUUID(), pay: crypto.randomUUID() },
					state: "pending",
					attempts: 0,
					nextAttemptAt: 0,
					...(over as object),
				});
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
			db.close();
		},
		[clientOrderId, over] as const,
	);
}

test.describe("Offline sync queue", () => {
	test("OFFL-P03 queued sale shows in the indicator and syncs once, also after reload", async ({
		page,
		context,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await seedOutbox(page, "11111111-1111-4111-8111-111111111111");

		// Server unreachable: the connectivity probe fails, the entry stays queued.
		let probes = 0;
		const down = (route: Route) => {
			probes++;
			return route.abort("internetdisconnected");
		};
		await page.route("**/api/v1/payment-methods*", down);
		await page.reload();
		const count = page.locator("[data-queue-count]");
		await expect(count).toHaveText("Belum tersinkron: 1");
		expect(api.createOrderCalls).toBe(0);

		// Offline: badge and count, no manual retry button.
		await context.setOffline(true);
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
		await expect(page.locator("[data-queue-retry]")).toHaveCount(0);
		await context.setOffline(false);
		// The `online` trigger probes, fails, and leaves the entry queued.
		await expect.poll(() => probes).toBeGreaterThan(0);
		await expect(page.locator("[data-queue-retry]")).toBeEnabled();
		expect(api.createOrderCalls).toBe(0);

		await page.unroute("**/api/v1/payment-methods*", down);
		// A retry timer may win the race with the button; either way one sync empties the queue.
		await expect(async () => {
			const retry = page.locator("[data-queue-retry]");
			if (await retry.isEnabled()) await retry.click({ timeout: 2000 });
			await expect(count).toHaveCount(0, { timeout: 2000 });
		}).toPass();
		expect(api.createOrderCalls).toBe(1);
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 1, cashReceived: 20000 },
		]);
		const [order] = [...api.orders.values()];
		expect(order.status).toBe("paid");
		expect(order.clientOrderId).toBe("11111111-1111-4111-8111-111111111111");

		// OFFL-N06: reload fires the app-load trigger again; nothing left to send.
		await page.reload();
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await expect(count).toHaveCount(0);
		expect(api.createOrderCalls).toBe(1);
		expect(api.orders.size).toBe(1);
	});
});

test.describe("Offline app shell", () => {
	test("OFFL-P01 reload while offline still shows the app shell with the offline indicator", async ({
		page,
		context,
	}) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/promotions");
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
		await expect(page.locator("[data-offline-indicator]")).toHaveText(
			"Offline",
		);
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
			.toEqual([...CATALOG_KEYS]);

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

test.describe("Offline cash checkout", () => {
	const kopi = (page: Page) =>
		page.locator("div.cursor-pointer").filter({ hasText: "Kopi Susu" });

	async function readyOffline(page: Page, context: BrowserContext) {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await waitForShell(page);
		await kopi(page).click();
		await expect(page.getByText("1 item").first()).toBeVisible();
		await expect
			.poll(async () => (await catalogKeys(page)).sort())
			.toEqual([...CATALOG_KEYS]);
		await context.setOffline(true);
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
		return api;
	}

	test("OFFL-P04 offline cash checkout queues, shows the temp receipt, syncs once when online", async ({
		page,
		context,
	}) => {
		const api = await readyOffline(page, context);
		await page.getByRole("button", { name: /^Bayar/ }).click();
		const dialog = page.getByRole("dialog");
		// Non-cash methods and promo are not offered offline.
		await expect(dialog.getByText("Offline: hanya Tunai")).toBeVisible();
		await expect(dialog.getByText("QRIS")).toHaveCount(0);
		await expect(dialog.getByRole("combobox")).toHaveCount(0);
		await dialog.getByPlaceholder("Masukkan jumlah").fill("20000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		const receipt = dialog.locator("[data-offline-receipt]");
		await expect(receipt).toHaveAttribute(
			"data-offline-receipt",
			/^OFF-\d{4}$/,
		);
		await expect(receipt).toContainText("belum tersinkron");
		await expect(page.locator("[data-queue-count]")).toHaveText(
			"Belum tersinkron: 1",
		);
		await dialog.getByRole("button", { name: "Tutup" }).click();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		expect(api.createOrderCalls).toBe(0);

		await context.setOffline(false);
		await expect(page.locator("[data-queue-count]")).toHaveCount(0);
		expect(api.createOrderCalls).toBe(1);
		expect(api.orders.size).toBe(1);
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 1, cashReceived: 20000 },
		]);
		expect([...api.orders.values()][0].status).toBe("paid");
	});

	test("OFFL-N08 full queue refuses the sale with the sync-first message and keeps the cart", async ({
		page,
		context,
	}) => {
		await readyOffline(page, context);
		await page.evaluate(async () => {
			const db: IDBDatabase = await new Promise((res, rej) => {
				const r = indexedDB.open("pos-outbox", 1);
				r.onupgradeneeded = () =>
					r.result
						.createObjectStore("outbox", { keyPath: "clientOrderId" })
						.createIndex("by_created", "createdAtClient");
				r.onsuccess = () => res(r.result);
				r.onerror = () => rej(r.error);
			});
			const tx = db.transaction("outbox", "readwrite");
			for (let i = 0; i < 50; i++)
				tx.objectStore("outbox").add({
					clientOrderId: `fill-${i}`,
					localRef: `OFF-${String(i).padStart(4, "0")}`,
					userId: "someone-else",
					createdAtClient: new Date().toISOString(),
					payload: {
						type: "dine_in",
						items: [],
						paymentMethodId: 1,
						cashReceived: 0,
					},
					snapshot: { items: [], expectedTotal: 0 },
					keys: { create: `c${i}`, pay: `p${i}` },
					state: "pending",
					attempts: 0,
					nextAttemptAt: 0,
				});
			await new Promise((res) => {
				tx.oncomplete = res;
			});
			db.close();
		});
		await page.getByRole("button", { name: /^Bayar/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByPlaceholder("Masukkan jumlah").fill("20000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();
		await expect(page.getByText(/Sinkronkan dulu/)).toBeVisible();
		await expect(dialog.locator("[data-offline-receipt]")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Batal" }).click();
		await expect(page.getByText("1 item").first()).toBeVisible();
	});
});

test("OFFL-P05 login in the same session syncs the queued sale without a reload", async ({
	page,
}) => {
	const api = await mockApi(page);
	await page.goto("/id/login");
	await seedOutbox(page, "22222222-2222-4222-8222-222222222222");
	await page.locator("#email").fill(USERS.cashier.email);
	await page.locator("#password").fill(USERS.cashier.password);
	await page.getByRole("button", { name: "Masuk" }).click();
	await expect.poll(() => api.createOrderCalls).toBe(1);
	expect(api.orders.size).toBe(1);
});

test.describe("Offline guards", () => {
	const kopi = (page: Page) =>
		page.locator("div.cursor-pointer").filter({ hasText: "Kopi Susu" });
	const logout = (page: Page) =>
		page
			.getByRole("button", { name: /logout|keluar/i })
			.first()
			.click();
	const outboxCount = (page: Page) =>
		page.evaluate(
			() =>
				new Promise<number>((resolve, reject) => {
					const r = indexedDB.open("pos-outbox", 1);
					r.onerror = () => reject(r.error);
					r.onsuccess = () => {
						const q = r.result
							.transaction("outbox", "readonly")
							.objectStore("outbox")
							.count();
						q.onsuccess = () => {
							r.result.close();
							resolve(q.result);
						};
					};
				}),
		);

	test("OFFL-N09 OFFL-P06 offline sale blocks logout, syncs once online, then logout clears catalog cache and outbox", async ({
		page,
		context,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await waitForShell(page);
		await kopi(page).click();
		await expect
			.poll(async () => (await catalogKeys(page)).sort())
			.toEqual([...CATALOG_KEYS]);
		await context.setOffline(true);
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
		await page.getByRole("button", { name: /^Bayar/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByPlaceholder("Masukkan jumlah").fill("20000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();
		await expect(dialog.locator("[data-offline-receipt]")).toBeVisible();
		await dialog.getByRole("button", { name: "Tutup" }).click();

		await logout(page);
		await expect(
			page.getByText("penjualan belum tersinkron di perangkat ini"),
		).toBeVisible();
		await expect(page).not.toHaveURL(/login/);
		expect(await outboxCount(page)).toBe(1);
		expect(api.createOrderCalls).toBe(0);

		await context.setOffline(false);
		await expect(page.locator("[data-queue-count]")).toHaveCount(0);
		expect(api.createOrderCalls).toBe(1);
		expect(api.orders.size).toBe(1);
		expect([...api.orders.values()][0].status).toBe("paid");

		await logout(page);
		await expect(page).toHaveURL(/\/id\/login$/);
		expect(await outboxCount(page)).toBe(0);
		expect(await catalogKeys(page)).toEqual([]);
	});

	test("OFFL-N10 closing the register is blocked while a sale is unsynced", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await seedOutbox(page, "22222222-2222-4222-8222-222222222222");
		await page
			.getByRole("button", { name: /Mesin Kasir Terbuka|Register Open/ })
			.click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Aktual").fill("100000");
		await dialog.getByRole("button", { name: "Tutup Mesin Kasir" }).click();
		await expect(
			page.getByText("Sinkronkan dulu sebelum menutup mesin kasir"),
		).toBeVisible();
		expect(api.shiftCalls).toEqual([]);
		await expect(dialog.getByText("Shift Berakhir")).toHaveCount(0);
		await expect(dialog).toBeVisible();
	});

	test("OFFL-N11 a 401 with queued sales asks for a re-login instead of redirecting", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await seedOutbox(page, "33333333-3333-4333-8333-333333333333");
		await page.route("**/api/v1/payment-methods*", (route) =>
			route.fulfill({
				status: 401,
				contentType: "application/json",
				body: JSON.stringify({ message: "Unauthorized" }),
			}),
		);
		await page.reload();
		await expect(page.getByText("Sesi berakhir.")).toBeVisible();
		await expect(page).toHaveURL(/\/id\/order$/);
		await expect(page.locator("[data-queue-count]")).toHaveText(
			"Belum tersinkron: 1",
		);
		expect(api.createOrderCalls).toBe(0);
		expect(await outboxCount(page)).toBe(1);
	});

	test("OFFL-N12 online checkout that cannot reach the server falls back to the queue and creates one order", async ({
		page,
	}) => {
		// The first POST reaches the server (order created), then its answer is lost.
		const api = await mockApi(page, {
			signedInAs: "cashier",
			loseFirstOrderAnswer: true,
		});
		await page.goto("/id/order");
		await kopi(page).click();
		await expect(page.getByText("1 item").first()).toBeVisible();
		await page.getByRole("button", { name: /^Bayar/ }).click();

		const dialog = page.getByRole("dialog");
		await expect(dialog.getByText("Offline: hanya Tunai")).toBeVisible();
		await dialog.getByPlaceholder("Masukkan jumlah").fill("20000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();
		await expect(dialog.locator("[data-offline-receipt]")).toBeVisible();
		await dialog.getByRole("button", { name: "Tutup" }).click();
		await expect(page.locator("[data-queue-count]")).toHaveCount(0);
		// The server made the order on the lost attempt; the queued retry (same
		// clientOrderId) is a second request that must not make a second order.
		expect(api.createOrderCalls).toBeGreaterThanOrEqual(2);
		expect(api.orders.size).toBe(1);
		const [order] = [...api.orders.values()];
		expect(order.status).toBe("paid");
		expect(order.clientOrderId).toBeTruthy();
	});

	test("OFFL-N13 conflict and other-user entries do not block logout or closing the register", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await seedOutbox(page, "44444444-4444-4444-8444-444444444444", {
			state: "conflict",
			conflict: { reason: "rejected", detail: "x", at: Date.now() },
		});
		await seedOutbox(page, "55555555-5555-4555-8555-555555555555", {
			userId: "someone-else",
		});

		await page
			.getByRole("button", { name: /Mesin Kasir Terbuka|Register Open/ })
			.click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Uang Aktual").fill("100000");
		await dialog.getByRole("button", { name: "Tutup Mesin Kasir" }).click();
		await expect(dialog.getByText("Shift Berakhir")).toBeVisible();
		expect(api.shiftCalls).toHaveLength(1);
		await dialog.getByRole("button", { name: "Tutup" }).click();

		await logout(page);
		await expect(page).toHaveURL(/\/id\/login$/);
		// Never deleted: they wait for the review screen.
		expect(await outboxCount(page)).toBe(2);
	});
});

test.describe("Offline add to cart (#497)", () => {
	const tile = (page: Page, name: string) =>
		page.locator("div.cursor-pointer").filter({ hasText: name });

	/** Online load, then offline without reload (a reload would reset TanStack's online state). */
	async function goOffline(
		page: Page,
		context: BrowserContext,
		cacheTeh: boolean,
	) {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await waitForShell(page);
		await tile(page, "Kopi Susu").click();
		await expect
			.poll(async () => (await catalogKeys(page)).includes("product-p-1"))
			.toBe(true);
		if (cacheTeh)
			// Only IndexedDB has `product-p-2`: no in-memory query data to answer for it.
			await page.evaluate(async () => {
				const db: IDBDatabase = await new Promise((res, rej) => {
					const r = indexedDB.open("pos-catalog", 1);
					r.onsuccess = () => res(r.result);
					r.onerror = () => rej(r.error);
				});
				const store = db
					.transaction("catalog", "readwrite")
					.objectStore("catalog");
				const src = await new Promise<{ v: object }>((res) => {
					const q = store.get("product-p-1");
					q.onsuccess = () => res(q.result);
				});
				await new Promise<void>((res) => {
					const q = store.put({
						key: "product-p-2",
						at: Date.now(),
						v: { ...src.v, id: "p-2", name: "Teh Manis" },
					});
					q.onsuccess = () => res();
				});
				db.close();
			});
		await context.setOffline(true);
		// mockApi fulfils in-browser, so the network must be cut at the route too.
		await page.route("**/api/v1/**", (route) =>
			route.abort("internetdisconnected"),
		);
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
	}

	test("OFFL-P07 offline click on a cached product adds it to the cart", async ({
		page,
		context,
	}) => {
		await goOffline(page, context, true);
		await tile(page, "Teh Manis").click();
		await expect(page.getByText("Teh Manis").nth(1)).toBeVisible();
		await expect(page.getByText("2 item").first()).toBeVisible();
		await expect(page.locator(".animate-spin")).toHaveCount(0);
	});

	test("OFFL-N14 offline click on a product missing from the cache shows an error, no hang", async ({
		page,
		context,
	}) => {
		await goOffline(page, context, false);
		await tile(page, "Teh Manis").click();
		await expect(page.getByText("Gagal memuat info produk")).toBeVisible();
		await expect(page.locator(".animate-spin")).toHaveCount(0);
		await expect(page.getByText("1 item").first()).toBeVisible();
	});
});

test.describe("Offline reload of the cashier page (#498)", () => {
	/** Signed in, shell precached, session and shift in the device cache. */
	async function loadedOnline(page: Page) {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await waitForShell(page);
		await expect
			.poll(async () => await catalogKeys(page))
			.toEqual(expect.arrayContaining(["session", "shift-current"]));
	}

	const cutNetwork = async (page: Page, context: BrowserContext) => {
		await context.setOffline(true);
		await page.route("**/api/**", (route) =>
			route.abort("internetdisconnected"),
		);
	};

	test("OFFL-P08 reload of /order while offline opens the cashier page from the device cache", async ({
		page,
		context,
	}) => {
		await loadedOnline(page);
		await cutNetwork(page, context);
		await page.reload();

		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await expect(page.getByText("cashier@example.com")).toBeVisible();
		await expect(page.getByText("Mesin Kasir Terbuka")).toBeVisible();
		await expect(page.locator("[data-offline-indicator]")).toBeVisible();
		await expect(page.locator("[data-error-page]")).toHaveCount(0);
	});

	test("OFFL-N15 reload offline without a stored session shows the offline screen, not the cashier page", async ({
		page,
		context,
	}) => {
		await mockApi(page);
		await page.goto("/id/login");
		await waitForShell(page);
		await cutNetwork(page, context);
		await page.goto("/id/order");

		await expect(
			page
				.getByRole("paragraph")
				.filter({ hasText: "Halaman ini butuh koneksi" }),
		).toBeVisible();
		await expect(page.getByText("Kopi Susu")).toHaveCount(0);
	});

	test("OFFL-N16 a session that ended online is not served from the device cache after going offline", async ({
		page,
		context,
	}) => {
		await loadedOnline(page);
		// Server no longer knows the session (answers 200 with no user, like Better Auth).
		await page.route("**/api/auth/get-session", (route) =>
			route.fulfill({ json: null }),
		);
		await page.reload();
		await expect(page).toHaveURL(/\/id\/login/);
		await expect.poll(async () => await catalogKeys(page)).toEqual([]);

		await page.unroute("**/api/auth/get-session");
		await cutNetwork(page, context);
		await page.goto("/id/order");

		await expect(
			page
				.getByRole("paragraph")
				.filter({ hasText: "Halaman ini butuh koneksi" }),
		).toBeVisible();
		await expect(page.getByText("Kopi Susu")).toHaveCount(0);
	});

	test("OFFL-N19 logout while offline lands on login and the dashboard is not reachable from the cache", async ({
		page,
		context,
	}) => {
		await mockApi(page);
		await page.goto("/id/login");
		await page.locator("#email").fill(USERS.cashier.email);
		await page.locator("#password").fill(USERS.cashier.password);
		await page.getByRole("button", { name: "Masuk" }).click();
		await expect(page).not.toHaveURL(/login/);
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await waitForShell(page);
		await expect
			.poll(async () => await catalogKeys(page))
			.toEqual(expect.arrayContaining(["session"]));

		await cutNetwork(page, context);
		await page
			.getByRole("button", { name: /logout|keluar/i })
			.first()
			.click();

		await expect(page).toHaveURL(/\/id\/login/);
		await expect(page.locator("#email")).toBeVisible();
		await expect.poll(async () => await catalogKeys(page)).toEqual([]);
		await page.goto("/id/order");
		// Signed out here: the guard sends the visitor to login, never to the cached dashboard.
		await expect(page).toHaveURL(/\/id\/login/);
		await expect(page.locator("#email")).toBeVisible();
		await expect(page.getByText("Kopi Susu")).toHaveCount(0);
	});

	test("OFFL-N20 sign-out left pending by an offline logout is sent once online and /login stays on login", async ({
		page,
		context,
	}) => {
		const api = await mockApi(page);
		await page.goto("/id/login");
		await page.locator("#email").fill(USERS.cashier.email);
		await page.locator("#password").fill(USERS.cashier.password);
		await page.getByRole("button", { name: "Masuk" }).click();
		await expect(page).not.toHaveURL(/login/);
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu")).toBeVisible();
		await waitForShell(page);

		await context.setOffline(true);
		const down = (route: Route) => route.abort("internetdisconnected");
		await page.route("**/api/**", down);
		await page
			.getByRole("button", { name: /logout|keluar/i })
			.first()
			.click();
		await expect(page).toHaveURL(/\/id\/login/);
		expect(api.signOutCalls).toBe(0);

		await page.unroute("**/api/**", down);
		await context.setOffline(false);
		// The `online` event ends the server session once.
		await expect.poll(() => api.signOutCalls).toBe(1);
		await page.goto("/id/login");
		await expect(page.locator("#email")).toBeVisible();
		await expect(page).toHaveURL(/\/id\/login/);
		expect(api.signOutCalls).toBe(1);
	});
});
