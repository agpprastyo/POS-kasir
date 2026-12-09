import { mockApi, type Role } from "./support/mock-api";
import { expect, test } from "./support/test";

// Responsive guardrail (#124): no horizontal page overflow at phone, tablet and desktop widths.
const WIDTHS = [375, 768, 1024, 1440];
const LONG = "Kopi Susu Gula Aren Extra Shot Oat Milk Large Panas Spesial";

const SCREENS: { name: string; path: string; role: Role | null }[] = [
	{ name: "login", path: "/id/login", role: null },
	{ name: "dashboard", path: "/id", role: "admin" },
	{ name: "order", path: "/id/order", role: "admin" },
	{ name: "product", path: "/id/product", role: "admin" },
	{ name: "product-detail", path: "/id/product/p-1", role: "admin" },
	{ name: "promotions", path: "/id/promotions", role: "admin" },
	{ name: "customers", path: "/id/customers", role: "admin" },
	{ name: "users", path: "/id/users", role: "admin" },
	{ name: "transactions", path: "/id/transactions?status=all", role: "admin" },
	{ name: "reports", path: "/id/reports", role: "admin" },
	{ name: "settings", path: "/id/settings", role: "admin" },
	{ name: "activity-logs", path: "/id/activity-logs", role: "admin" },
	{ name: "account", path: "/id/account", role: "admin" },
];

const stamp = "2026-12-06 10:00:00";
const products = [1, 2, 3].map((i) => ({
	productId: `p-${i}`,
	productName: `${LONG} ${i}`,
	totalQuantity: 5,
	totalRevenue: 75000,
	totalSold: 5,
	totalCogs: 25000,
	grossProfit: 50000,
}));
// Long values force the widest layout the tables and cards can get.
const data = {
	stockHistory: {
		"p-1": [1, 2, 3].map((i) => ({
			id: `h${i}`,
			productId: "p-1",
			changeAmount: -i,
			previousStock: 10,
			newStock: 10 - i,
			reason: `Catatan riwayat stok yang panjang sekali untuk menguji tabel ${"x".repeat(60)}`,
			createdAt: stamp,
		})),
	},
	customers: [1, 2].map((i) => ({
		id: `c${i}`,
		name: `Pelanggan Dengan Nama Panjang Sekali ${i}`,
		phone: "081234567890",
		email: `pelanggan.panjang.sekali${i}@contoh-domain-panjang.example.com`,
		address: "Jalan Panjang Sekali Nomor 123 Kelurahan Contoh Kota Contoh",
		createdAt: stamp,
	})),
	orders: ["paid", "open", "refunded"].map((status, i) => ({
		id: `o${i}`,
		orderNumber: `ORD-${i}`,
		status,
		type: "dine_in",
		netTotal: 25000,
		createdAt: stamp,
		items: [{ productName: LONG, quantity: 2, priceAtSale: 15000 }],
	})),
	users: [
		{
			id: "u1",
			name: "Admin Dengan Nama Panjang Sekali",
			email: "admin.panjang@contoh-domain-panjang.example.com",
			role: "admin",
			isActive: 1,
			createdAt: stamp,
		},
	],
	promotions: [
		{
			id: "pr1",
			name: "Diskon Akhir Pekan Spesial Nama Sangat Panjang Sekali",
			description: "Deskripsi promosi yang panjang untuk menguji pembungkusan",
			discountType: "percentage",
			discountValue: 10,
			isActive: true,
			startDate: null,
			endDate: null,
			createdAt: stamp,
		},
	],
	activityLogs: [
		{
			id: "l1",
			userId: "u1",
			userName: "Admin",
			actionType: "CREATE",
			entityType: "PRODUCT",
			entityId: "p-1-sangat-panjang-sekali-identifier",
			details: JSON.stringify({ name: LONG, extra: "x".repeat(80) }),
			createdAt: stamp,
		},
	],
	reports: {
		"/reports/products": { products },
		"/reports/profit-products": { products },
		"/reports/profit-summary": {
			orderCount: 3,
			totalRevenue: 100000,
			totalCogs: 40000,
			grossProfit: 60000,
		},
		"/reports/cashier-performance": [
			{
				userId: "u1",
				username: "Kasir Dengan Nama Panjang Sekali",
				orderCount: 3,
				totalSales: 100000,
			},
		],
	},
};

for (const theme of ["light", "dark"]) {
	for (const width of WIDTHS) {
		test.describe(`no horizontal overflow ${theme} ${width}px`, () => {
			test.beforeEach(async ({ page }) => {
				await page.addInitScript(
					(t) => localStorage.setItem("theme", t),
					theme,
				);
				await page.setViewportSize({ width, height: 900 });
			});

			for (const { name, path, role } of SCREENS) {
				test(name, async ({ page }) => {
					const api = await mockApi(page, {
						signedInAs: role ?? undefined,
						...data,
					});
					api.products[0].name = LONG;
					await page.goto(path);
					await expect(page.locator("main, form, h1").first()).toBeVisible();
					// wait for data to render, then for layout to settle
					await page.waitForLoadState("networkidle");
					await expect(async () => {
						const { sw, iw } = await page.evaluate(() => ({
							sw: document.documentElement.scrollWidth,
							iw: window.innerWidth,
						}));
						expect(sw).toBeLessThanOrEqual(iw);
					}).toPass({ timeout: 5000 });
					// the dashboard scrolls inside <main>: it must not clip content sideways either
					const main = page.locator("main");
					if (await main.count()) {
						const m = await main.first().evaluate((el) => ({
							sw: el.scrollWidth,
							cw: el.clientWidth,
						}));
						expect(m.sw).toBeLessThanOrEqual(m.cw);
					}
				});
			}
		});
	}
}

test("product category filter is a 44px tap target (#124 retest)", async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id/product");
	const filter = page
		.getByRole("combobox")
		.filter({ hasText: "Semua Kategori" });
	await expect(filter).toBeVisible();
	const box = await filter.boundingBox();
	expect(box?.height).toBeGreaterThanOrEqual(44);
});

test("tablet 768px keeps the cart sheet, not a cramped side cart", async ({
	page,
}) => {
	await page.setViewportSize({ width: 768, height: 900 });
	await mockApi(page, { signedInAs: "cashier" });
	await page.goto("/id/order");
	await expect(page.locator("div.lg\\:flex")).toBeHidden();
	await expect(page.locator("div.lg\\:hidden button").last()).toBeVisible();
});
