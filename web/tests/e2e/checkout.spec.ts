import { expect, type Page, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

// Kopi Susu 15.000 + Teh Manis 8.000 = 23.000, +11% tax = 25.530
const TOTAL = 25530;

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

		expect(api.createOrderBodies).toHaveLength(1);
		expect(api.createOrderHeaders[0]["x-idempotency-key"]).toBeTruthy();

		const dialog = page.getByRole("dialog");
		await expect(dialog.getByText(/25\.530/).first()).toBeVisible();

		// Radix does not fire onValueChange for the already-active tab, so
		// switch away and back to select Cash as the payment method.
		await dialog.getByRole("tab", { name: "QRIS", exact: true }).click();
		await dialog.getByRole("tab", { name: "Cash" }).click();

		await dialog.getByPlaceholder("Masukkan jumlah").fill("30000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		expect(api.payManualBodies).toEqual([
			{ payment_method_id: 1, cash_received: 30000, version: 1 },
		]);
		// change = 30.000 - 25.530
		await expect(page.getByText(/4\.470/).first()).toBeVisible();
	});

	test("rejects insufficient cash", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByRole("tab", { name: "QRIS", exact: true }).click();
		await dialog.getByRole("tab", { name: "Cash" }).click();
		await dialog.getByPlaceholder("Masukkan jumlah").fill("1000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(page.getByText("Uang tunai kurang!")).toBeVisible();
		await expect(dialog).toBeVisible();
		expect(api.payManualBodies).toHaveLength(0);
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
			{ payment_method_id: 3, cash_received: TOTAL, version: 1 },
		]);
	});
});
