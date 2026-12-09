import type { Page } from "@playwright/test";
import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// Overflow guard (#216): no element may be narrower than its own content.
// Intentional scroll containers (overflow-x auto/scroll) and ellipsis-truncated text are skipped.
const WIDTHS = [375, 768, 1024, 1440];
const PATHS = [
	"/id",
	"/id/product",
	"/id/promotions",
	"/id/users",
	"/id/customers",
	"/id/transactions?status=all",
	"/id/reports",
	"/id/activity-logs",
	"/id/settings",
	"/id/account",
];
const stamp = "2026-12-06 10:00:00";
const orders = ["paid", "open", "refunded"].map((status, i) => ({
	id: `o${i}`,
	orderNumber: `ORD-63BEF29${i}`,
	status,
	type: "dine_in",
	netTotal: 25000,
	createdAt: stamp,
	items: [{ productName: "Kopi Susu", quantity: 2, priceAtSale: 15000 }],
}));

const findOverflow = (page: Page) =>
	page.evaluate(() => {
		const out: string[] = [];
		for (const el of document.querySelectorAll("body *")) {
			if (el.scrollWidth <= el.clientWidth) continue;
			if (el.classList.contains("sr-only") || !el.clientWidth) continue;
			const s = getComputedStyle(el);
			if (s.overflowX === "auto" || s.overflowX === "scroll") continue;
			if (s.textOverflow === "ellipsis") continue;
			const cls = String(el.getAttribute("class") ?? "").slice(0, 80);
			out.push(
				`${el.tagName.toLowerCase()}.${cls} ${el.scrollWidth}>${el.clientWidth} "${(el.textContent ?? "").trim().slice(0, 30)}"`,
			);
		}
		return out;
	});

for (const width of WIDTHS) {
	test.describe(`no clipped content ${width}px`, () => {
		for (const path of PATHS) {
			test(path, async ({ page }) => {
				await page.setViewportSize({ width, height: 900 });
				await mockApi(page, { signedInAs: "admin", orders });
				await page.goto(path);
				await expect(page.locator("main")).toBeVisible();
				await page.waitForLoadState("networkidle");
				await expect(async () => {
					expect(await findOverflow(page)).toEqual([]);
				}).toPass({ timeout: 5000 });
			});
		}
	});
}
