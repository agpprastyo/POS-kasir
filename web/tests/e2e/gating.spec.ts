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
		for (const label of ["Produk", "Akun"]) {
			await expect(
				page.locator("nav a", { hasText: label }).first(),
			).toBeVisible();
		}
		// no pos.use and no customer read (#651): checkout, history and customers are hidden
		for (const label of [
			"Kasir",
			"Transaksi",
			"Pelanggan",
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
