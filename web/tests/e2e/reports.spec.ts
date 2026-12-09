import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Reports date params (#202)", () => {
	test("dashboard and reports send startDate/endDate and show data", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			reports: {
				"/reports/dashboard-summary": {
					totalOrders: 7,
					totalRevenue: 123000,
					lowStockCount: 1,
				},
				"/reports/sales": [
					{ createdAt: new Date().toISOString(), netTotal: 45000 },
				],
			},
		});
		await page.goto("/id");
		await expect(page.getByText("Rp 123.000").first()).toBeVisible();
		await page.goto("/id/reports");
		await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
	});
});
