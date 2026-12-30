import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Worker list data", () => {
	test("promotions without dates render instead of crashing", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			promotions: [
				{
					id: "pr1",
					name: "Diskon Tanpa Tanggal",
					discountType: "percentage",
					discountValue: 10,
					isActive: true,
					startDate: null,
					endDate: null,
					createdAt: "2026-12-06 10:00:00",
				},
			],
		});
		await page.goto("/id/promotions");
		await expect(
			page.locator("table").getByText("Diskon Tanpa Tanggal"),
		).toBeVisible();
	});

	test("refunded order has a label and no pay button", async ({ page }) => {
		await mockApi(page, {
			signedInAs: "admin",
			orders: [
				{
					id: "o1",
					orderNumber: "R1",
					status: "refunded",
					type: "dine_in",
					netTotal: 10000,
					createdAt: "2026-12-06 10:00:00",
				},
			],
		});
		await page.goto("/id/transactions?status=all");
		await expect(page.locator("table").getByText("Dikembalikan")).toBeVisible();
		await expect(page.getByRole("button", { name: /^Bayar/ })).toHaveCount(0);
	});
});
