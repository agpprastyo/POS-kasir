import { expect, test } from "@playwright/test";
import { mockApi, type Role } from "./support/mock-api";

const MENU = {
	Ringkasan: ["admin", "manager", "cashier"],
	Kasir: ["admin", "manager", "cashier"],
	Transaksi: ["admin", "manager", "cashier"],
	Pelanggan: ["admin", "manager", "cashier"],
	Akun: ["admin", "manager", "cashier"],
	Produk: ["admin", "manager"],
	Promosi: ["admin", "manager"],
	Laporan: ["admin", "manager"],
	Pengguna: ["admin", "manager"],
	Pengaturan: ["admin", "manager"],
	"Log Aktivitas": ["admin"],
} as Record<string, Role[]>;

const ADMIN_PAGES = [
	"/id/product",
	"/id/promotions",
	"/id/settings",
	"/id/users",
	"/id/reports",
	"/id/activity-logs",
];

test.describe("RBAC sidebar", () => {
	for (const role of ["admin", "manager", "cashier"] as Role[]) {
		test(`${role} sees only permitted menu items`, async ({ page }) => {
			await mockApi(page, { signedInAs: role });
			await page.goto("/id");
			await expect(
				page.getByRole("link", { name: "Kasir" }).first(),
			).toBeVisible();
			for (const [label, roles] of Object.entries(MENU)) {
				const link = page.locator("nav a", { hasText: label });
				if (roles.includes(role)) {
					await expect(link.first()).toBeVisible();
				} else {
					await expect(link).toHaveCount(0);
				}
			}
		});
	}
});

test.describe("RBAC route guard", () => {
	for (const path of ADMIN_PAGES) {
		test(`cashier on ${path} sees access denied, not login`, async ({
			page,
		}) => {
			await mockApi(page, { signedInAs: "cashier" });
			await page.goto(path);
			await expect(page).toHaveURL(/\/id\/forbidden$/);
			await expect(page.getByRole("alert")).toContainText("Akses Ditolak");
			await expect(page).not.toHaveURL(/login/);
			await page.getByRole("link", { name: "Kembali ke Beranda" }).click();
			await expect(page).toHaveURL(/\/id$/);
		});
	}

	test("manager is denied activity logs only", async ({ page }) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/activity-logs");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
		await page.goto("/id/reports");
		await expect(page).toHaveURL(/\/id\/reports$/);
	});

	test("admin opens activity logs", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/activity-logs");
		await expect(page).toHaveURL(/\/id\/activity-logs/);
	});

	test("API 403 renders the friendly page instead of a raw error", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.route("**/api/v1/users**", (route) =>
			route.fulfill({
				status: 403,
				contentType: "application/json",
				body: JSON.stringify({ message: "Forbidden: requires manager role" }),
			}),
		);
		await page.goto("/id/users");
		await expect(page.getByRole("alert")).toContainText("Akses Ditolak");
		await expect(page.getByText("Request failed with status code")).toHaveCount(
			0,
		);
	});
});
