import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// PNTC: AUTH-P33 AUTH-N74
test.describe("Permission-based gating (web)", () => {
	test("AUTH-P33 user in a custom role sees only the permitted menu", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			sessionUser: {
				role: "Staf Gudang",
				permissions: ["product.create", "product.update"],
			},
		});
		await page.goto("/id");
		await expect(
			page.getByRole("link", { name: "Kasir" }).first(),
		).toBeVisible();
		for (const label of ["Produk", "Pelanggan", "Akun"]) {
			await expect(
				page.locator("nav a", { hasText: label }).first(),
			).toBeVisible();
		}
		for (const label of [
			"Laporan",
			"Pengguna",
			"Pengaturan",
			"Log Aktivitas",
			"Promosi",
		]) {
			await expect(page.locator("nav a", { hasText: label })).toHaveCount(0);
		}
	});

	test("AUTH-N74 route without its permission is sent to /forbidden", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			sessionUser: {
				role: "Staf Gudang",
				permissions: ["product.create", "product.update"],
			},
		});
		await page.goto("/id/users");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
		await page.goto("/id/reports");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
	});
});
