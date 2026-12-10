import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Category description (#223)", () => {
	test("table shows description column, truncated with title, dash when empty", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await expect(
			page.getByRole("columnheader", { name: "Deskripsi" }),
		).toBeVisible();
		const withDesc = page.getByRole("row", { name: /Minuman/ });
		await expect(withDesc.getByTitle("Kopi, teh, dan jus")).toBeVisible();
		await expect(
			page
				.getByRole("row", { name: /Makanan/ })
				.getByRole("cell")
				.nth(1),
		).toHaveText("-");
	});

	test("create sends trimmed description; empty sends null", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();

		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Snack");
		await dialog.locator("#description").fill("  Camilan ringan  ");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();

		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		await dialog.locator("#name").fill("Polos");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();

		expect(api.categoryBodies).toEqual([
			{
				method: "POST",
				body: { name: "Snack", description: "Camilan ringan" },
			},
			{ method: "POST", body: { name: "Polos", description: null } },
		]);
	});

	test("edit preloads description and clearing it sends null", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await page
			.getByRole("row", { name: /Minuman/ })
			.getByRole("button", { name: "Buka menu" })
			.click();
		await page.getByRole("menuitem", { name: "Edit Detail" }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("#description")).toHaveValue(
			"Kopi, teh, dan jus",
		);
		await dialog.locator("#description").fill("");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();
		expect(api.categoryBodies).toEqual([
			{ method: "PUT", body: { name: "Minuman", description: null } },
		]);
	});

	test("description input is capped at 200 chars", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Panjang");
		await dialog.locator("#description").pressSequentially("x".repeat(201));
		await expect(dialog.locator("#description")).toHaveValue("x".repeat(200));
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();
		expect(api.categoryBodies).toEqual([
			{
				method: "POST",
				body: { name: "Panjang", description: "x".repeat(200) },
			},
		]);
	});
});
