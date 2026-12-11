import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

const open = async (
	page: import("@playwright/test").Page,
	role: "admin" | "manager" = "admin",
) => {
	const api = await mockApi(page, { signedInAs: role });
	await page.goto("/id/settings");
	await page.getByRole("tab", { name: "Alasan Pembatalan" }).click();
	return api;
};

test.describe("Cancellation reasons CRUD (#224)", () => {
	// PNTC: CANR-P03, CANR-P07
	test("admin sees active and inactive reasons with a toggle", async ({
		page,
	}) => {
		await open(page);
		await expect(page.getByRole("row", { name: /Salah pesan/ })).toBeVisible();
		await expect(
			page.getByRole("switch", { name: "Status Salah pesan" }),
		).toBeChecked();
		await expect(
			page.getByRole("switch", { name: "Status Stok habis" }),
		).not.toBeChecked();
	});

	// PNTC: CANR-P01, CANR-P07
	test("add sends trimmed name and shows the row", async ({ page }) => {
		const api = await open(page);
		await page.getByRole("button", { name: /Tambah Alasan/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#reason").fill("  Barang rusak  ");
		await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole("row", { name: /Barang rusak/ })).toBeVisible();
		expect(api.reasonCalls).toEqual([
			{
				method: "POST",
				body: {
					reason: "Barang rusak",
					description: null,
					isActive: undefined,
				},
			},
		]);
	});

	// PNTC: CANR-N03
	test("duplicate name (any case) is refused with 409 and nothing is added", async ({
		page,
	}) => {
		const api = await open(page);
		await page.getByRole("button", { name: /Tambah Alasan/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#reason").fill("SALAH PESAN");
		await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
		await expect(
			page.getByText("Cancellation reason already exists"),
		).toBeVisible();
		await expect(dialog).toBeVisible();
		expect(api.reasons.map((r) => r.reason)).not.toContain("SALAH PESAN");
	});

	// PNTC: CANR-N02
	test("empty name cannot be submitted; input is capped at 100 chars", async ({
		page,
	}) => {
		const api = await open(page);
		await page.getByRole("button", { name: /Tambah Alasan/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#reason").fill("   ");
		await expect(
			dialog.getByRole("button", { name: "Simpan", exact: true }),
		).toBeDisabled();
		await dialog.locator("#reason").fill("");
		await dialog.locator("#reason").pressSequentially("x".repeat(101));
		await expect(dialog.locator("#reason")).toHaveValue("x".repeat(100));
		expect(api.reasonCalls).toEqual([]);
	});

	// PNTC: CANR-P07
	test("edit pre-fills, keeps active state and saves", async ({ page }) => {
		const api = await open(page);
		await page.getByRole("button", { name: "Ubah Pelanggan batal" }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("#reason")).toHaveValue("Pelanggan batal");
		await expect(dialog.locator("#description")).toHaveValue(
			"Pelanggan berubah pikiran",
		);
		await dialog.locator("#reason").fill("Pelanggan menolak");
		await dialog.getByRole("button", { name: "Simpan", exact: true }).click();
		await expect(dialog).toBeHidden();
		await expect(
			page.getByRole("row", { name: /Pelanggan menolak/ }),
		).toBeVisible();
		expect(api.reasonCalls).toEqual([
			{
				method: "PUT",
				id: 2,
				body: {
					reason: "Pelanggan menolak",
					description: "Pelanggan berubah pikiran",
					isActive: true,
				},
			},
		]);
	});

	// PNTC: CANR-P07
	test("toggle deactivates then activates through PUT", async ({ page }) => {
		const api = await open(page);
		const sw = page.getByRole("switch", { name: "Status Salah pesan" });
		await sw.click();
		await expect(sw).not.toBeChecked();
		await sw.click();
		await expect(sw).toBeChecked();
		expect(
			api.reasonCalls.map((c) => [
				c.method,
				c.id,
				(c.body as { isActive: boolean }).isActive,
			]),
		).toEqual([
			["PUT", 1, false],
			["PUT", 1, true],
		]);
	});

	// PNTC: CANR-P05, CANR-P07, CANR-N06
	test("delete asks first; unused reason is removed", async ({ page }) => {
		const api = await open(page);
		await page.getByRole("button", { name: "Hapus Salah pesan" }).click();
		const alert = page.getByRole("alertdialog");
		await alert.getByRole("button", { name: "Batal" }).click();
		expect(api.reasonCalls).toEqual([]);

		await page.getByRole("button", { name: "Hapus Salah pesan" }).click();
		await alert.getByRole("button", { name: "Hapus", exact: true }).click();
		await expect(page.getByRole("row", { name: /Salah pesan/ })).toBeHidden();
		expect(api.reasonCalls).toEqual([{ method: "DELETE", id: 1 }]);
	});

	// PNTC: CANR-P06
	test("delete of a reason used by orders deactivates it instead", async ({
		page,
	}) => {
		const api = await open(page);
		await page.getByRole("button", { name: "Hapus Pelanggan batal" }).click();
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Hapus", exact: true })
			.click();
		await expect(
			page.getByText("dipakai pesanan, jadi dinonaktifkan"),
		).toBeVisible();
		await expect(
			page.getByRole("switch", { name: "Status Pelanggan batal" }),
		).not.toBeChecked();
		expect(api.reasons.find((r) => r.id === 2)?.isActive).toBe(false);
	});

	// PNTC: CANR-N01
	test("manager sees only active reasons and no edit controls", async ({
		page,
	}) => {
		const api = await open(page, "manager");
		await expect(page.getByRole("row", { name: /Salah pesan/ })).toBeVisible();
		await expect(page.getByRole("row", { name: /Stok habis/ })).toBeHidden();
		await expect(
			page.getByRole("button", { name: /Tambah Alasan/ }),
		).toBeHidden();
		await expect(page.getByRole("switch")).toHaveCount(0);
		expect(api.requests).not.toContain("GET /cancellation-reasons?all=1");
		expect(api.forbidden).toEqual([]);
	});
});
