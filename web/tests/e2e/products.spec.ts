import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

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

	// PNTC: PROD-P21
	test("barcode and sku: sent trimmed on create, omitted when empty, shown in the table (#527)", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("tab", { name: "Tampilan List" }).click();
		const kopi = page.getByRole("row", { name: /Kopi Susu/ });
		await expect(kopi).toContainText("8991001");
		await expect(kopi).toContainText("KOPI-01");

		await page.getByRole("button", { name: /Tambah Produk/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Es Jeruk");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#price").fill("6000");
		await dialog.locator("#barcode").fill("  899200  ");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();
		await expect(dialog).toBeHidden();
		expect(api.productBodies[0].body).toMatchObject({ barcode: "899200" });
		expect(api.productBodies[0].body).not.toHaveProperty("sku");
		await expect(page.getByRole("row", { name: /Es Jeruk/ })).toContainText(
			"899200",
		);
	});

	// PNTC: PROD-P21
	test("clearing the barcode on edit sends null", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product/p-1");
		await page.getByRole("button", { name: "Edit Produk" }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("#barcode")).toHaveValue("8991001");
		await expect(dialog.locator("#sku")).toHaveValue("KOPI-01");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#barcode").fill("");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();
		await expect(dialog).toBeHidden();
		expect(api.productBodies[0].body).toMatchObject({ barcode: null });
		expect(api.productBodies[0].body).not.toHaveProperty("sku");
	});

	// PNTC: PROD-P22
	test("search finds a product by barcode or sku (#527)", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("tab", { name: "Tampilan List" }).click();
		const search = page.getByPlaceholder(/Cari nama, barcode/);
		await search.fill("kopi-01");
		await expect(page.getByRole("row", { name: /Kopi Susu/ })).toBeVisible();
		await expect(page.getByRole("row", { name: /Teh Manis/ })).toHaveCount(0);
		await search.fill("8991001");
		await expect(page.getByRole("row", { name: /Kopi Susu/ })).toBeVisible();
	});

	// PNTC: PROD-N25
	test("duplicate barcode shows the server message on the field (#527)", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Kopi Kembar");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#price").fill("1000");
		await dialog.locator("#barcode").fill("8991001");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();
		await expect(
			dialog.getByText("Barcode already exists", { exact: true }),
		).toBeVisible();
		await expect(dialog).toBeVisible();
		await expect(dialog.locator("#barcode")).toHaveValue("8991001");
		expect(api.productBodies).toHaveLength(1);

		await dialog.locator("#barcode").fill("8991002");
		await expect(dialog.getByText("Barcode already exists")).toHaveCount(0);
		await dialog.locator("#sku").fill("KOPI-01");
		await dialog.locator("#barcode").fill("");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();
		await expect(
			dialog.getByText("SKU already exists", { exact: true }),
		).toBeVisible();
	});

	// PNTC: PROD-N26
	test("barcode input is capped at 64 characters (#527)", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#barcode").pressSequentially("9".repeat(65));
		await expect(dialog.locator("#barcode")).toHaveValue("9".repeat(64));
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
		await page.goto("/id/product/p-1");
		await page.getByRole("button", { name: "Edit Produk" }).click();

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

	test("detail: click a card opens it, edit saves in place, back keeps filter and page", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product?search=s&limit=1&page=2");
		await page.getByRole("link", { name: /Teh Manis/ }).click();
		await expect(page).toHaveURL(/\/id\/product\/p-2\?/);
		await expect(
			page.getByRole("heading", { name: "Teh Manis", level: 1 }),
		).toBeVisible();
		await expect(
			page.getByRole("heading", { name: "Riwayat Stok" }),
		).toBeVisible();

		await page.getByRole("button", { name: "Edit Produk" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#name").fill("Teh Manis Aren");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();
		await expect(dialog).toBeHidden();
		await expect(
			page.getByRole("heading", { name: "Teh Manis Aren", level: 1 }),
		).toBeVisible();
		expect(api.productBodies).toMatchObject([
			{ method: "PATCH", body: { name: "Teh Manis Aren" } },
		]);

		await page.getByRole("link", { name: "Kembali ke daftar produk" }).click();
		await expect(page).toHaveURL(/\/id\/product\?/);
		const url = new URL(page.url());
		expect(url.searchParams.get("search")).toBe("s");
		expect(url.searchParams.get("limit")).toBe("1");
		expect(url.searchParams.get("page")).toBe("2");
	});

	test("detail: table row opens the detail", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await page.getByRole("tab", { name: "Tampilan List" }).click();
		await page.getByRole("row", { name: /Teh Manis/ }).click();
		await expect(page).toHaveURL(/\/id\/product\/p-2/);
		await expect(
			page.getByRole("heading", { name: "Teh Manis", level: 1 }),
		).toBeVisible();
	});

	test("detail: delete asks for confirmation, then returns to the list with the same filter", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product/p-2?search=teh&page=1");
		await page.getByRole("button", { name: "Hapus Produk" }).click();
		const confirm = page.getByRole("alertdialog");
		await expect(confirm).toContainText("Teh Manis");
		await confirm.getByRole("button", { name: "Batal" }).click();
		expect(api.productDeletes).toEqual([]);

		await page.getByRole("button", { name: "Hapus Produk" }).click();
		await page.getByRole("button", { name: "Ya, Hapus" }).click();
		await expect(page).toHaveURL(/\/id\/product\?.*search=teh/);
		expect(api.productDeletes).toEqual(["p-2"]);
		await expect(page.getByText("Tidak ada produk ditemukan.")).toBeVisible();
	});

	test("detail: stock history is listed", async ({ page }) => {
		await mockApi(page, {
			signedInAs: "admin",
			stockHistory: {
				"p-1": [
					{
						id: "h1",
						productId: "p-1",
						changeAmount: 5,
						previousStock: 5,
						newStock: 10,
						reason: "Restock mingguan",
						createdAt: "2026-12-06 10:00:00",
					},
				],
			},
		});
		await page.goto("/id/product/p-1");
		await expect(
			page.locator("table").getByText("Restock mingguan"),
		).toBeVisible();
	});

	// PNTC: STK-P04
	test("detail: editing stock adds the new history row without reload (#264)", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product/p-1");
		await expect(page.getByText("Manual adjustment")).toHaveCount(0);

		await page.getByRole("button", { name: "Edit Produk" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#stock").fill("15");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();

		await expect(dialog).toBeHidden();
		const row = page.getByRole("row").filter({ hasText: "Manual adjustment" });
		await expect(row).toContainText("+5");
		await expect(row).toContainText("Stok Masuk");
	});

	// PNTC: STK-N05
	test("detail: editing without a stock change adds no history row (#264)", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product/p-1");
		await page.getByRole("button", { name: "Edit Produk" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Minuman").click();
		await dialog.locator("#name").fill("Kopi Susu Baru");
		await dialog.getByRole("button", { name: "Simpan Produk" }).click();

		await expect(dialog).toBeHidden();
		await expect(
			page.getByRole("heading", { name: "Kopi Susu Baru" }),
		).toBeVisible();
		expect(api.productBodies).toHaveLength(1);
		await expect(page.getByText("Manual adjustment")).toHaveCount(0);
	});

	test("detail: stock history Type badge is never empty (#175)", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			stockHistory: {
				"p-1": [
					{
						id: "h2",
						productId: "p-1",
						changeAmount: -2,
						previousStock: 10,
						newStock: 8,
						reason: "Order ORD-20261206-0001",
						createdAt: "2026-12-06 11:00:00",
					},
					{
						id: "h1",
						productId: "p-1",
						changeAmount: 5,
						previousStock: 5,
						newStock: 10,
						reason: "Restock mingguan",
						createdAt: "2026-12-06 10:00:00",
					},
					{
						id: "h0",
						productId: "p-1",
						changeAmount: -1,
						previousStock: 6,
						newStock: 5,
						reason: "Hitung ulang",
						createdAt: "2026-12-06 09:00:00",
					},
				],
			},
		});
		await page.goto("/id/product/p-1");
		const rows = page.getByRole("row");
		await expect(rows.filter({ hasText: "ORD-20261206-0001" })).toContainText(
			"Penjualan",
		);
		await expect(rows.filter({ hasText: "Restock mingguan" })).toContainText(
			"Restock",
		);
		await expect(rows.filter({ hasText: "Hitung ulang" })).toContainText(
			"Koreksi",
		);
	});

	test("list has no three-dot menu; trash keeps its own restore button", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product");
		await expect(page.getByRole("button", { name: "Buka menu" })).toHaveCount(
			0,
		);
		await page.getByRole("tab", { name: "Tampilan List" }).click();
		await expect(page.getByRole("button", { name: "Buka menu" })).toHaveCount(
			0,
		);

		await page.getByRole("tab", { name: /Sampah/ }).click();
		await page.getByRole("button", { name: "Pulihkan" }).click();
		await expect(page).toHaveURL(/\/id\/product/);
		expect(api.productRestores).toEqual(["p-9"]);
	});

	test("manager sees detail without delete; cashier cannot open it", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/product/p-1");
		await expect(
			page.getByRole("button", { name: "Edit Produk" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Hapus Produk" }),
		).toHaveCount(0);
	});

	test("cashier (data.read) opens the detail read-only, no edit, delete or stock history", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/product/p-1");
		await expect(page).toHaveURL(/\/id\/product\/p-1/);
		await expect(page.getByText("Kopi Susu").first()).toBeVisible();
		for (const name of ["Edit Produk", "Hapus Produk"])
			await expect(page.getByRole("button", { name })).toHaveCount(0);
		expect(api.requests.filter((r) => /stock-history/.test(r))).toEqual([]);
	});

	test("unknown product id shows a not-found state with a way back", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/product/nope");
		await expect(page.getByText("Produk tidak ditemukan")).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Kembali ke daftar produk" }),
		).toBeVisible();
	});
});
