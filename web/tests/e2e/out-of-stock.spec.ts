import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

// Order screen: collapsible "Stok Habis" section (#123).
const header = (page: import("@playwright/test").Page) =>
	page.getByRole("button", { name: /Stok Habis/ });
const oosCard = (page: import("@playwright/test").Page, name: string) =>
	page.locator("div.cursor-not-allowed").filter({ hasText: name });

async function open(page: import("@playwright/test").Page, extra = 1) {
	const api = await mockApi(page, { signedInAs: "cashier" });
	for (let i = 0; i < extra; i++) {
		api.products.push({
			id: `p-oos-${i}`,
			name: `Habis ${i}`,
			price: 5000,
			stock: 0,
		});
	}
	await page.goto("/id/order");
	await expect(page.getByText("Kopi Susu").first()).toBeVisible();
}

test.describe("collapsible out-of-stock section (#123)", () => {
	test("is closed by default and shows the count", async ({ page }) => {
		await open(page); // Roti Bakar + Habis 0 = 2
		const btn = header(page);
		await expect(btn).toHaveText("Stok Habis (2)");
		await expect(btn).toHaveAttribute("aria-expanded", "false");
		await expect(oosCard(page, "Roti Bakar")).toHaveCount(0);
	});

	test("click opens and closes", async ({ page }) => {
		await open(page);
		const btn = header(page);
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await expect(oosCard(page, "Roti Bakar")).toBeVisible();
		await expect(oosCard(page, "Habis 0")).toBeVisible();
		await btn.click();
		await expect(btn).toHaveAttribute("aria-expanded", "false");
		await expect(oosCard(page, "Roti Bakar")).toHaveCount(0);
	});

	test("Enter and Space toggle, header is a 44px target", async ({ page }) => {
		await open(page);
		const btn = header(page);
		expect((await btn.boundingBox())?.height).toBeGreaterThanOrEqual(44);
		await btn.focus();
		await page.keyboard.press("Enter");
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await page.keyboard.press("Space");
		await expect(btn).toHaveAttribute("aria-expanded", "false");
		await page.keyboard.press("Space");
		await expect(btn).toHaveAttribute("aria-expanded", "true");
		await expect(oosCard(page, "Roti Bakar")).toBeVisible();
	});

	test("closed content is hidden (not tab-focusable)", async ({ page }) => {
		await open(page);
		await expect(header(page)).toHaveAttribute("aria-expanded", "false");
		const content = page.locator("[data-slot=collapsible-content]");
		await expect(content).toHaveAttribute("hidden", "");
		await expect(content).toBeHidden();
	});

	test("no horizontal overflow at 375 when open", async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await open(page);
		await header(page).click();
		await expect(oosCard(page, "Roti Bakar")).toBeVisible();
		const { sw, iw } = await page.evaluate(() => ({
			sw: document.documentElement.scrollWidth,
			iw: window.innerWidth,
		}));
		expect(sw).toBeLessThanOrEqual(iw);
	});

	test("zero out-of-stock products: section not rendered", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		for (const p of api.products) if (p.stock === 0) p.stock = 3;
		await page.goto("/id/order");
		await expect(page.getByText("Kopi Susu").first()).toBeVisible();
		await expect(header(page)).toHaveCount(0);
	});
});
