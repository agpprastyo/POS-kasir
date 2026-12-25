import { expect, test } from "@playwright/test";
import { apiJson, apiLogin, loginViaUi, type Role } from "./support";

// Full post-deploy smoke against staging (issue #198): login as all 3 roles,
// cash checkout as cashier, stock + history verified. Writes one E2E- product
// and one order, then deletes the product. Refuse any non-staging host so a
// misconfigured job can never run this against production (prod.spec.ts is
// the read-only one). Localhost is allowed for running against a dev stack.
const BASE = process.env.SMOKE_BASE_URL ?? "https://staging-app.lokakas.id";
const hostname = new URL(BASE).hostname;
if (
	!(hostname.startsWith("staging-") && hostname.endsWith(".lokakas.id")) &&
	hostname !== "localhost" &&
	hostname !== "127.0.0.1"
) {
	throw new Error(
		`staging smoke refuses SMOKE_BASE_URL=${BASE}: not a staging-*.lokakas.id host or localhost`,
	);
}
const ORIGIN = new URL(BASE).origin;

type SmokeOrder = {
	id: string;
	orderNumber: string;
	netTotal: number;
	status: string;
};

for (const role of ["admin", "manager", "cashier"] as Role[]) {
	test(`login as ${role} lands on the dashboard`, async ({ page }) => {
		await loginViaUi(page, role);
		await expect(page.locator("body")).not.toBeEmpty();
	});
}

test("cashier cash checkout updates stock and appears in history", async ({
	page,
}) => {
	const name = `E2E-${Date.now()}`;
	const price = 15000;
	let productId = "";
	let openedShift = false;

	try {
		// Admin sets up an E2E- product.
		await loginViaUi(page, "admin");
		const categories = await apiJson<{ id: number }[]>(
			await page.request.get("/api/v1/categories"),
		);
		const created = await page.request.post("/api/v1/products", {
			data: {
				name,
				categoryId: categories[0]?.id ?? 1,
				price,
				costPrice: 5000,
				stock: 10,
			},
		});
		expect(
			created.ok(),
			`create product (HTTP ${created.status()})`,
		).toBeTruthy();
		productId = (await apiJson<{ id: string }>(created)).id;

		// Cashier pays cash through the real UI.
		await page.context().clearCookies();
		await loginViaUi(page, "cashier");

		// Cash pay needs the payer's own open shift (409 SHIFT_REQUIRED, #523/#536).
		// Close only a shift this test opened.
		const currentShift = await apiJson<unknown>(
			await page.request.get("/api/v1/shifts/current"),
		);
		if (!currentShift) {
			const started = await page.request.post("/api/v1/shifts/start", {
				data: { startingCash: 0 },
			});
			expect(
				started.ok(),
				`start cashier shift (HTTP ${started.status()})`,
			).toBeTruthy();
			openedShift = true;
		}

		await page.goto("/id/order");
		await page
			.locator("div.cursor-pointer, div.cursor-not-allowed")
			.filter({ hasText: name })
			.first()
			.click();
		await expect(page.getByText("1 item").first()).toBeVisible();

		const chargeBtn = page.getByRole("button", { name: /^Bayar/ });
		await expect(chargeBtn).toBeEnabled();
		await chargeBtn.click();
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		await dialog.getByPlaceholder("Masukkan jumlah").fill(String(price + 5000));
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();

		// History + stock through the API as manager.
		await page.context().clearCookies();
		await apiLogin(page.request, "manager", ORIGIN);
		const orders = await apiJson<SmokeOrder[]>(
			await page.request.get("/api/v1/orders"),
		);
		const order = orders.find((o) => o.netTotal === price);
		expect(order, "checkout order listed in GET /api/v1/orders").toBeTruthy();
		expect(order?.orderNumber).toMatch(/^ORD-/);

		const detail = await apiJson<{
			items: { productId: string; quantity: number }[];
		}>(await page.request.get(`/api/v1/orders/${order?.id}`));
		expect(detail.items).toContainEqual(
			expect.objectContaining({ productId, quantity: 1 }),
		);

		const product = await apiJson<{ stock: number }>(
			await page.request.get(`/api/v1/products/${productId}`),
		);
		expect(product.stock).toBe(9);

		const history = await apiJson<{ newStock: number }[]>(
			await page.request.get(`/api/v1/products/${productId}/stock-history`),
		);
		expect(history.some((h) => h.newStock === 9)).toBeTruthy();

		// Stock history also renders on the product detail page.
		await page.context().clearCookies();
		await loginViaUi(page, "manager");
		await page.goto(`/id/product/${productId}`);
		await expect(
			page.getByRole("heading", { name: "Riwayat Stok" }),
		).toBeVisible();
	} finally {
		await page.context().clearCookies();
		if (openedShift) {
			await apiLogin(page.request, "cashier", ORIGIN)
				.then(() => page.request.post("/api/v1/shifts/end", { data: {} }))
				.catch(() => undefined);
			await page.context().clearCookies();
		}
		if (productId) {
			await apiLogin(page.request, "admin", ORIGIN).catch(() => undefined);
			await page.request
				.delete(`/api/v1/products/${productId}`)
				.catch(() => undefined);
		}
	}
});
