import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Dashboard", () => {
	test("renders with empty report data", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id");
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(page.getByText("Metode Pembayaran")).toBeVisible();
		await expect(page.locator(".recharts-responsive-container")).toHaveCount(1);
		// no payment data: empty text, same as Produk Terlaris
		await expect(page.getByText("Tidak ada data tersedia")).toHaveCount(2);
	});

	test("tolerates a non-array payment payload", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.route("**/api/v1/reports/payment-methods**", (route) =>
			route.fulfill({ json: { data: {} } }),
		);
		await page.goto("/id");
		await expect(page.getByText("Metode Pembayaran")).toBeVisible();
		await expect(page.getByText("Tidak ada data tersedia")).toHaveCount(2);
	});
});
