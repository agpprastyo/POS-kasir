import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

// Kopi Susu 15.000 + Teh Manis 8.000 = 23.000 (the Worker adds no tax)
const TOTAL = 23000;

// Product card names are truncated to zero width, so click the clickable card.
const product = (page: Page, name: string) =>
	page
		.locator("div.cursor-pointer, div.cursor-not-allowed")
		.filter({ hasText: name });

async function addTwoProducts(page: Page) {
	await page.goto("/id/order");
	await product(page, "Kopi Susu").click();
	await product(page, "Teh Manis").click();
	await expect(page.getByText("2 item").first()).toBeVisible();
}

async function checkout(page: Page) {
	const chargeBtn = page.getByRole("button", { name: /^Bayar/ });
	await expect(chargeBtn).toBeEnabled();
	await chargeBtn.click();
	await expect(page.getByRole("dialog")).toBeVisible();
}

test.describe("POS checkout", () => {
	test("adds products to the cart and updates the total", async ({ page }) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();

		await product(page, "Kopi Susu").click();
		await product(page, "Teh Manis").click();
		await product(page, "Kopi Susu").click();

		const cart = page.locator("div.md\\:flex");
		await expect(cart.getByText("2 item")).toBeVisible();
		await expect(cart.getByText(/x 2$/)).toBeVisible();
		// 2 x 15.000 + 8.000 = 38.000 subtotal
		await expect(cart.getByText(/38\.000/).first()).toBeVisible();

		await cart
			.getByRole("button")
			.filter({ has: page.locator("svg.lucide-trash-2") })
			.first()
			.click();
		await expect(cart.getByText("1 item")).toBeVisible();
	});

	test("lists out-of-stock products separately and not addable", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await expect(
			page.locator("div.cursor-not-allowed").filter({ hasText: "Roti Bakar" }),
		).toHaveCount(1);
		await product(page, "Roti Bakar").click();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
	});

	test("pays with cash and clears the cart", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		expect(api.createOrderBodies).toEqual([
			{
				type: "dine_in",
				items: [
					{ productId: "p-1", quantity: 1 },
					{ productId: "p-2", quantity: 1 },
				],
			},
		]);
		expect(api.createOrderHeaders[0]["idempotency-key"]).toBeTruthy();

		const dialog = page.getByRole("dialog");
		await expect(dialog.getByText(/23\.000/).first()).toBeVisible();

		await dialog.getByPlaceholder("Masukkan jumlah").fill("30000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 1, cashReceived: 30000 },
		]);
		// change comes from the response `changeDue`: 30.000 - 23.000
		await expect(page.getByText(/7\.000/).first()).toBeVisible();
	});

	test("rejects insufficient cash", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByPlaceholder("Masukkan jumlah").fill("1000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(page.getByText("Uang tunai kurang!")).toBeVisible();
		await expect(dialog).toBeVisible();
		expect(api.payManualBodies).toHaveLength(0);
	});

	test("pays 50.000 cash for a lower total and shows the change from the API", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByPlaceholder("Masukkan jumlah").fill("50000");
		await expect(dialog.getByText(/27\.000/)).toBeVisible();
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(dialog).toBeHidden();
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 1, cashReceived: 50000 },
		]);
		expect(api.orders.get("o-1")).toMatchObject({
			status: "paid",
			cashReceived: 50000,
			changeDue: 27000,
		});
		await expect(page.getByText(/27\.000/).first()).toBeVisible();
	});

	test("sends optionIds, customerId and take_away for a variant order", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			customers: [{ id: "c-1", name: "Budi", phone: null }],
			options: {
				"p-1": [{ id: "opt-1", name: "Large", additionalPrice: 3000 }],
			},
		});
		await page.goto("/id/order");
		await product(page, "Kopi Susu").click();
		await page.getByText("Large").click();
		await expect(page.getByText("1 item").first()).toBeVisible();

		const cart = page.locator("div.md\\:flex");
		await cart.getByRole("combobox").click();
		await page.getByRole("option", { name: "Budi" }).click();
		await cart.getByRole("tab", { name: "Bawa Pulang" }).click();
		await checkout(page);

		expect(api.createOrderBodies).toEqual([
			{
				type: "take_away",
				customerId: "c-1",
				items: [{ productId: "p-1", quantity: 1, optionIds: ["opt-1"] }],
			},
		]);
		// 15.000 + 3.000 option
		await expect(
			page
				.getByRole("dialog")
				.getByText(/18\.000/)
				.first(),
		).toBeVisible();
	});

	test("hides the discount control and explains why (apply-promotion is not in the API)", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await expect(
			dialog.getByText("Diskon/promo belum tersedia di checkout."),
		).toBeVisible();
		await expect(dialog.getByRole("combobox")).toHaveCount(0);
	});

	test("pays with dynamic QRIS (Midtrans) by generating a QR code", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByRole("tab", { name: "QRIS", exact: true }).click();
		await dialog.getByRole("button", { name: "Buat QRIS" }).click();

		await expect(dialog.getByAltText("Kode QR")).toBeVisible();
		await expect(dialog.getByText("Scan QRIS untuk membayar")).toBeVisible();
		expect(api.midtransCalls).toEqual(["o-1"]);
	});

	test("pays with static QRIS via manual confirmation", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByRole("tab", { name: "QRIS Static" }).click();
		await dialog.getByRole("button", { name: "Konfirmasi Pembayaran" }).click();

		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 3, cashReceived: TOTAL },
		]);
	});
});
