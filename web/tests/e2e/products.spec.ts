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
		await dialog.getByLabel("Minuman").click();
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

	test("edit sends camelCase PATCH, keeps existing options read-only and posts only new options", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "admin",
			options: {
				"p-1": [{ id: "opt-1", name: "Large", additionalPrice: 3000 }],
			},
		});
		await page.goto("/id/product");
		await page.getByRole("button", { name: "Buka menu" }).first().click();
		await page.getByRole("menuitem", { name: "Edit Produk" }).click();

		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("#name")).toHaveValue("Kopi Susu");
		// saved variant: no inputs to edit, no image picker, and a clear note
		await expect(
			dialog.getByPlaceholder("Nama Varian (misal. Ukuran XL)"),
		).toBeDisabled();
		await expect(
			dialog.getByText(/Varian yang sudah tersimpan tidak dapat diubah/),
		).toBeVisible();

		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#costPrice").fill("4000");
		await dialog.getByRole("button", { name: "Tambah Varian" }).click();
		await dialog
			.getByPlaceholder("Nama Varian (misal. Ukuran XL)")
			.last()
			.fill("Extra Shot");
		await dialog.getByPlaceholder("Harga Tambahan").last().fill("2000");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();

		await expect(dialog).toBeHidden();
		expect(api.productBodies).toEqual([
			{
				method: "PATCH",
				body: {
					name: "Kopi Susu",
					categoryId: 2,
					price: 15000,
					costPrice: 4000,
					stock: 10,
				},
			},
		]);
		expect(api.optionBodies).toEqual([
			{ name: "Extra Shot", additionalPrice: 2000 },
		]);
	});

	test("category is a single choice", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByRole("radio", { name: "Makanan" }).click();
		await dialog.getByRole("radio", { name: "Minuman" }).click();
		await expect(
			dialog.getByRole("radio", { name: "Makanan" }),
		).not.toBeChecked();
		await expect(dialog.getByRole("radio", { name: "Minuman" })).toBeChecked();
	});
});
