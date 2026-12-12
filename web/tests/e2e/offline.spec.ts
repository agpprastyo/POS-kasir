import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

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

	test("OFFL-N03 /sw.js is served at the root and the cache is named per build", async ({
		request,
	}) => {
		const res = await request.get("/sw.js");
		expect(res.ok()).toBe(true);
		expect(await res.text()).toMatch(/pos-shell-[0-9a-f]{10}/);
	});
});
