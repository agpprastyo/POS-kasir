import { expect, type Locator, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

const MIN = 44;

// Retries: dialogs and sheets zoom/slide in, so the box is smaller or offset mid-animation.
async function expectTapTarget(el: Locator) {
	await expect(async () => {
		const box = await el.boundingBox();
		expect(box?.width).toBeGreaterThanOrEqual(MIN);
		expect(box?.height).toBeGreaterThanOrEqual(MIN);
	}).toPass({ timeout: 5000 });
}

// The two Radix Dialog a11y messages (#120); other console output is not this spec's concern.
const RADIX_A11Y =
	/requires a `?DialogTitle|Missing `?Description`? or `?aria-describedby/;
// Long enough that, without the cart fix, the line price ends past x=375 at 375px.
const LONG_NAME = "Kopi Susu Gula Aren Extra Shot Oat Milk Large Panas";

for (const theme of ["light", "dark"]) {
	test.describe(`tap targets ${theme}`, () => {
		test.beforeEach(async ({ page }) => {
			await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
		});

		test("desktop sidebar: logo link, language select, theme toggle", async ({
			page,
		}) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await mockApi(page, { signedInAs: "cashier" });
			await page.goto("/id/order");
			const sidebar = page.locator("div.hidden.md\\:block").first();
			await expectTapTarget(sidebar.locator("a[href='/id']").first());
			await expectTapTarget(sidebar.getByRole("combobox").first());
			await expectTapTarget(
				sidebar.getByRole("button", { name: "Ganti tema" }).first(),
			);
		});

		test("product detail actions, trash restore and dialog Close", async ({
			page,
		}) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await mockApi(page, { signedInAs: "admin" });
			await page.goto("/id/product/p-1");
			for (const name of ["Edit Produk", "Hapus Produk"])
				await expectTapTarget(page.getByRole("button", { name }));
			await expectTapTarget(
				page.getByRole("link", { name: "Kembali ke daftar produk" }),
			);
			await page.goto("/id/product?tab=trash");
			await expectTapTarget(page.getByRole("button", { name: "Pulihkan" }));
			await page.getByRole("button", { name: /Tambah Produk/ }).click();
			await expectTapTarget(
				page.getByRole("dialog").getByRole("button", { name: "Close" }),
			);
		});

		test("mobile cart sheet: no overflow, price visible, Close and customer select", async ({
			page,
		}) => {
			const errors: string[] = [];
			page.on("console", (m) => {
				if (m.type() === "error" || m.type() === "warning")
					errors.push(m.text());
			});
			await page.setViewportSize({ width: 375, height: 800 });
			const api = await mockApi(page, { signedInAs: "cashier" });
			api.products[0].name = LONG_NAME;
			await page.goto("/id/order");
			await page
				.locator("div.cursor-pointer")
				.filter({ hasText: LONG_NAME })
				.click();
			await page.locator("div.lg\\:hidden button").last().click();

			const sheet = page.getByRole("dialog");
			await expect(sheet).toBeVisible();
			await expectTapTarget(sheet.getByRole("button", { name: "Close" }));
			await expectTapTarget(sheet.getByRole("combobox"));

			await expect(async () => {
				const line = sheet
					.getByTestId("cart-line")
					.filter({ hasText: LONG_NAME });
				const pb = await line.getByText(/^Rp\s15\.000$/).boundingBox();
				expect((pb?.x ?? 0) + (pb?.width ?? 0)).toBeLessThanOrEqual(375);
				const sb = await sheet.boundingBox();
				expect(sb?.x).toBe(0);
				expect(sb?.width).toBeGreaterThanOrEqual(375);
				expect(
					await page.evaluate(() => document.documentElement.scrollWidth),
				).toBeLessThanOrEqual(375);
			}).toPass({ timeout: 5000 });
			expect(errors.filter((e) => RADIX_A11Y.test(e))).toEqual([]);
		});

		test("mobile nav drawer: Close, language, theme, logo, no Radix warnings", async ({
			page,
		}) => {
			const errors: string[] = [];
			page.on("console", (m) => {
				if (m.type() === "error" || m.type() === "warning")
					errors.push(m.text());
			});
			await page.setViewportSize({ width: 375, height: 800 });
			await mockApi(page, { signedInAs: "cashier" });
			await page.goto("/id");
			await page.getByRole("button", { name: /navigasi/i }).click();
			const drawer = page.getByRole("dialog");
			await expectTapTarget(drawer.getByRole("button", { name: "Close" }));
			await expectTapTarget(drawer.getByRole("combobox").first());
			await expectTapTarget(
				drawer.getByRole("button", { name: "Ganti tema" }).first(),
			);
			await expectTapTarget(drawer.locator("a[href='/id']").first());
			expect(errors.filter((e) => RADIX_A11Y.test(e))).toEqual([]);
		});
	});
}

test("order screen has no product card menu (in stock and out of stock)", async ({
	page,
}) => {
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id/order");
	// names truncate to zero width, so assert on the cards themselves
	await expect(
		page.locator("div.cursor-pointer").filter({ hasText: "Kopi Susu" }),
	).toHaveCount(1);
	await page.getByRole("button", { name: /Stok Habis/ }).click();
	await expect(
		page.locator("div.cursor-not-allowed").filter({ hasText: "Roti Bakar" }),
	).toHaveCount(1);
	await expect(page.getByRole("button", { name: "Buka menu" })).toHaveCount(0);
});
