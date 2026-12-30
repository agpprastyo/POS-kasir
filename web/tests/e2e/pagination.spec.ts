import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// Stock history pages at 10 rows (#229): one page hides the pager, more than one shows it.
const history = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		id: `h${i + 1}`,
		productId: "p-1",
		changeAmount: 1,
		previousStock: i,
		newStock: i + 1,
		reason: `Restock ${i + 1}`,
		createdAt: "2026-12-06 10:00:00",
	}));

test.describe("pagination is hidden on a single page (#229)", () => {
	test("1 page: no pager", async ({ page }) => {
		await mockApi(page, {
			signedInAs: "admin",
			stockHistory: { "p-1": history(3) },
		});
		await page.goto("/id/product/p-1");
		await expect(
			page.locator("table").getByText("Restock 1", { exact: true }),
		).toBeVisible();
		await expect(page.getByText(/Halaman \d+ dari \d+/)).toHaveCount(0);
		await expect(page.getByRole("button", { name: /Selanjutnya/ })).toHaveCount(
			0,
		);
	});

	test("more than 1 page: pager shown and next works", async ({ page }) => {
		await mockApi(page, {
			signedInAs: "admin",
			stockHistory: { "p-1": history(11) },
		});
		await page.goto("/id/product/p-1");
		await expect(page.getByText("Halaman 1 dari 2")).toBeVisible();
		await page.getByRole("button", { name: /Selanjutnya/ }).click();
		await expect(page.getByText("Halaman 2 dari 2")).toBeVisible();
	});
});
