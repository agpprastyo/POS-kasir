import { mockApi } from "./support/mock-api";
import { expect, type Page, test } from "./support/test";

// Kopi Susu 15.000 + Teh Manis 8.000 = 23.000 (the Worker adds no tax)
const TOTAL = 23000;

const PROMO_10 = {
	id: "pr-10",
	name: "Diskon 10%",
	discountType: "percentage",
	discountValue: 10,
	minOrderAmount: 0,
	isActive: true,
	startDate: null,
	endDate: null,
	deletedAt: null,
};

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

		const cart = page.locator("div.lg\\:flex");
		await expect(cart.getByText("2 item")).toBeVisible();
		await expect(cart.getByText(/x 2$/)).toBeVisible();
		// 2 x 15.000 + 8.000 = 38.000 subtotal
		await expect(cart.getByText(/38\.000/).first()).toBeVisible();

		await cart
			.getByTestId("cart-line")
			.first()
			.getByRole("button")
			.filter({ has: page.locator("svg.lucide-trash-2") })
			.click();
		await expect(cart.getByText("1 item")).toBeVisible();
	});

	test("lists out-of-stock products separately and not addable", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await page.getByRole("button", { name: /Stok Habis/ }).click();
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
				// Shared with the offline fallback so a lost answer cannot become two orders (#404).
				clientOrderId: expect.any(String),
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

		const cart = page.locator("div.lg\\:flex");
		await cart.getByRole("combobox").click();
		await page.getByRole("option", { name: "Budi" }).click();
		await cart.getByRole("tab", { name: "Bawa Pulang" }).click();
		await checkout(page);

		expect(api.createOrderBodies).toEqual([
			{
				clientOrderId: expect.any(String),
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

	test("applies a percentage promotion, shows the net total and pays cash on it", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			promotions: [PROMO_10],
		});
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Promosi").click();
		await page.getByRole("option", { name: "Diskon 10%" }).click();

		// 10% of 23.000 = 2.300, net 20.700
		await expect(dialog.getByText("-Rp 2.300")).toBeVisible();
		await expect(dialog.getByText("Rp 20.700").first()).toBeVisible();
		expect(api.applyPromotionBodies).toEqual([{ promotionId: "pr-10" }]);

		await dialog.getByPlaceholder("Masukkan jumlah").fill("25000");
		// change from the net total: 25.000 - 20.700
		await expect(dialog.getByText("Rp 4.300")).toBeVisible();
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(dialog).toBeHidden();
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 1, cashReceived: 25000 },
		]);
		expect(api.orders.get("o-1")).toMatchObject({
			status: "paid",
			discountAmount: 2300,
			netTotal: 20700,
			changeDue: 4300,
		});
	});

	test("removes the promotion with Tanpa promosi (sends null)", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			promotions: [PROMO_10],
		});
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Promosi").click();
		await page.getByRole("option", { name: "Diskon 10%" }).click();
		await expect(dialog.getByText("Rp 20.700").first()).toBeVisible();

		await dialog.getByLabel("Promosi").click();
		await page.getByRole("option", { name: "Tanpa promosi" }).click();
		await expect(dialog.getByText("-Rp 0")).toBeVisible();
		await expect(dialog.getByText("Rp 23.000").first()).toBeVisible();
		expect(api.applyPromotionBodies).toEqual([
			{ promotionId: "pr-10" },
			{ promotionId: null },
		]);
	});

	test("shows the API error once for an inactive promotion and keeps the total", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			promotions: [
				PROMO_10,
				{ ...PROMO_10, id: "pr-off", name: "Diskon Mati" },
			],
		});
		await addTwoProducts(page);
		await checkout(page);

		// The list only shows active promotions: flip it on the API after the dialog loaded.
		const dialog = page.getByRole("dialog");
		await expect.poll(() => api.requests).toContain("GET /promotions");
		(api.promotions[1] as { isActive?: boolean }).isActive = false;
		await dialog.getByLabel("Promosi").click();
		await page.getByRole("option", { name: "Diskon Mati" }).click();

		await expect(page.getByText("Promotion is not active")).toHaveCount(1);
		await expect(dialog.getByText("-Rp 0")).toBeVisible();
		await expect(dialog.getByText("Rp 23.000").first()).toBeVisible();
		expect(api.orders.get("o-1")).toMatchObject({ discountAmount: 0 });
	});

	test("disables a promotion whose minimum order is above the total", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			promotions: [
				{ ...PROMO_10, id: "pr-min", name: "Min 50rb", minOrderAmount: 50000 },
			],
		});
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByLabel("Promosi").click();
		const option = page.getByRole("option", { name: /Min 50rb/ });
		await expect(option).toHaveAttribute("aria-disabled", "true");
		await expect(option).toContainText("min. Rp 50.000");
		expect(api.applyPromotionBodies).toHaveLength(0);
	});

	test("shows the API error when the minimum order is not met", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			promotions: [PROMO_10],
		});
		await addTwoProducts(page);
		await checkout(page);

		// The mock raises the minimum after the list loaded (stale promotion list).
		const dialog = page.getByRole("dialog");
		await expect.poll(() => api.requests).toContain("GET /promotions");
		(api.promotions[0] as { minOrderAmount?: number }).minOrderAmount = 50000;
		await dialog.getByLabel("Promosi").click();
		await page.getByRole("option", { name: "Diskon 10%" }).click();

		await expect(
			page.getByText("Order total is below the promotion minimum of 50000"),
		).toHaveCount(1);
		await expect(dialog.getByText("Rp 23.000").first()).toBeVisible();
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

	test("pays Transfer Bank and Debit / EDC via manual confirmation (seed ids 3 and 4)", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier" });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByRole("tab", { name: "Transfer Bank" }).click();
		// not a fake QR: the cashier just confirms the received transfer
		await expect(dialog.getByAltText("QRIS Static")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Konfirmasi Pembayaran" }).click();

		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		expect(api.payManualBodies).toEqual([
			{ paymentMethodId: 3, cashReceived: TOTAL },
		]);

		await addTwoProducts(page);
		await checkout(page);
		await page
			.getByRole("dialog")
			.getByRole("tab", { name: "Debit / EDC" })
			.click();
		await page
			.getByRole("dialog")
			.getByRole("button", { name: "Konfirmasi Pembayaran" })
			.click();
		await expect(page.getByRole("dialog")).toBeHidden();
		expect(api.payManualBodies.at(-1)).toEqual({
			paymentMethodId: 4,
			cashReceived: TOTAL,
		});
	});

	test("double click on Bayar creates one order and one deduction", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "cashier", delayMs: 300 });
		await addTwoProducts(page);

		const chargeBtn = page.getByRole("button", { name: /^Bayar/ });
		// two clicks in the same task: React has not re-rendered the disabled state yet
		await chargeBtn.evaluate((el: HTMLElement) => {
			el.click();
			el.click();
		});
		await expect(page.getByRole("dialog")).toBeVisible();

		expect(api.createOrderCalls).toBe(1);
		expect(api.orders.size).toBe(1);
		expect(api.products.find((p) => p.id === "p-1")?.stock).toBe(9);
	});

	test("retry after a failed checkout reuses the Idempotency-Key until the cart changes", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			apiStock: { "p-2": 0 },
		});
		await addTwoProducts(page);
		const chargeBtn = page.getByRole("button", { name: /^Bayar/ });

		await chargeBtn.click();
		// the API message shows once; the generic "failed" text must not hide it
		await expect(
			page.getByText("Insufficient stock for Teh Manis"),
		).toBeVisible();
		await expect(page.getByText("Gagal membuat pesanan")).toHaveCount(0);
		await expect(chargeBtn).toBeEnabled();
		await chargeBtn.click();
		await expect.poll(() => api.createOrderCalls).toBe(2);
		const [first, second] = api.createOrderHeaders.map(
			(h) => h["idempotency-key"],
		);
		expect(first).toBeTruthy();
		expect(second).toBe(first);

		await page
			.locator("div.lg\\:flex")
			.getByRole("button")
			.filter({ has: page.locator("svg.lucide-trash-2") })
			.last()
			.click();
		await chargeBtn.click();
		await expect.poll(() => api.createOrderCalls).toBe(3);
		expect(api.createOrderHeaders[2]["idempotency-key"]).not.toBe(first);
	});

	test("double click on Bayar Pesanan sends one payment", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "cashier", delayMs: 300 });
		await addTwoProducts(page);
		await checkout(page);

		const dialog = page.getByRole("dialog");
		await dialog.getByPlaceholder("Masukkan jumlah").fill("30000");
		await dialog
			.getByRole("button", { name: "Bayar Pesanan" })
			.evaluate((el: HTMLElement) => {
				el.click();
				el.click();
			});
		await expect(dialog).toBeHidden();
		expect(api.payManualBodies).toHaveLength(1);
		expect(api.orders.get("o-1")).toMatchObject({ status: "paid" });
	});

	test("a customer that does not exist shows the API error", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "cashier",
			customers: [{ id: "c-1", name: "Budi", phone: null }],
		});
		await page.route("**/api/v1/customers*", (route) =>
			route.fulfill({
				contentType: "application/json",
				body: JSON.stringify({ data: [{ id: "c-gone", name: "Hantu" }] }),
			}),
		);
		await page.goto("/id/order");
		await product(page, "Kopi Susu").click();
		await page.locator("div.lg\\:flex").getByRole("combobox").click();
		await page.getByRole("option", { name: "Hantu" }).click();
		await page.getByRole("button", { name: /^Bayar/ }).click();
		await expect(page.getByText("Customer c-gone not found")).toBeVisible();
		await expect(page.getByRole("dialog")).toHaveCount(0);
	});
});
