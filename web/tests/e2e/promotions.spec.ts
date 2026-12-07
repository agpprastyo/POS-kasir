import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

test.describe("Promotions", () => {
	test("create sends the camelCase promoSchema body and the row appears", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Tambah Promosi" }).click();

		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("E2E-Promo 1207");
		await dialog.locator("#discount_value").fill("10");
		// fields the Worker does not store are not offered
		await expect(dialog.getByText("Cakupan Promosi")).toHaveCount(0);
		await expect(dialog.getByText("Aturan Promosi")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();

		await expect(dialog).toBeHidden();
		expect(api.promotionBodies).toEqual([
			{
				name: "E2E-Promo 1207",
				discountType: "percentage",
				discountValue: 10,
				isActive: true,
			},
		]);
		await expect(page.getByText("E2E-Promo 1207")).toBeVisible();
		await expect(page.getByText("10%")).toBeVisible();

		// row menu: delete only (no update route), and it hits DELETE /promotions/:id
		await page.getByRole("button", { name: "Buka menu" }).click();
		await expect(page.getByRole("menuitem")).toHaveText([/Hapus/]);
		await page.getByRole("menuitem", { name: "Hapus" }).click();
		await page.getByRole("button", { name: "Hapus" }).click();
		await expect(page.getByText("E2E-Promo 1207")).toHaveCount(0);
		expect(api.requests).toContain("DELETE /promotions/pr-1");
	});
});
