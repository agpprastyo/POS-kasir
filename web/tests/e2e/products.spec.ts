import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

test.describe("Products", () => {
	test("create sends camelCase categoryId and costPrice and they are kept", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();

		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Es Teh");
		await dialog.getByLabel("Minuman").check();
		await dialog.locator("#price").fill("7000");
		await dialog.locator("#costPrice").fill("2500");
		await dialog.locator("#stock").fill("20");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();

		await expect(dialog).toBeHidden();
		expect(api.productBodies).toEqual([
			{
				method: "POST",
				body: {
					name: "Es Teh",
					categoryId: 2,
					price: 7000,
					costPrice: 2500,
					stock: 20,
				},
			},
		]);
		expect(api.products.at(-1)).toMatchObject({
			name: "Es Teh",
			categoryId: 2,
			costPrice: 2500,
		});
	});

	test("create without category cannot be submitted", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();

		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Tanpa Kategori");
		await dialog.locator("#price").fill("7000");

		await expect(
			dialog.getByRole("button", { name: "Simpan Produk" }),
		).toBeDisabled();
		expect(api.productBodies).toHaveLength(0);
	});
});
