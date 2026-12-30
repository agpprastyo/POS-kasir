import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

const PROMO = {
	id: "pr-1",
	name: "Diskon Akhir Tahun",
	description: null,
	discountType: "percentage",
	discountValue: 10,
	maxDiscountAmount: 5000,
	minOrderAmount: 20000,
	isActive: true,
	startDate: null,
	endDate: null,
	deletedAt: null,
};

test.describe("Promotions", () => {
	test("create sends the camelCase promoSchema body and the row appears", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Tambah Promosi" }).click();

		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("E2E-Promo 1207");
		await dialog.locator("#discountValue").fill("10");
		// fields the Worker does not store are not offered
		await expect(dialog.getByText("Cakupan Promosi")).toHaveCount(0);
		await expect(dialog.getByText("Aturan Promosi")).toHaveCount(0);
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();

		await expect(dialog).toBeHidden();
		expect(api.promotionBodies).toEqual([
			{
				name: "E2E-Promo 1207",
				discountType: "percentage",
				discountValue: 10,
				minOrderAmount: 0,
				isActive: true,
			},
		]);
		await expect(
			page.locator("table").getByText("E2E-Promo 1207"),
		).toBeVisible();
		await expect(page.locator("table").getByText("10%")).toBeVisible();

		// row menu: edit and delete, and delete hits DELETE /promotions/:id
		await page
			.locator("table")
			.getByRole("button", { name: "Buka menu" })
			.click();
		await expect(page.getByRole("menuitem")).toHaveText([/Ubah/, /Hapus/]);
		await page.getByRole("menuitem", { name: "Hapus" }).click();
		await page.getByRole("button", { name: "Hapus" }).click();
		await expect(page.getByText("E2E-Promo 1207")).toHaveCount(0);
		expect(api.requests).toContain("DELETE /promotions/pr-1");
	});

	test("create sends maxDiscountAmount (percentage only) and minOrderAmount", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Tambah Promosi" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Capped");
		await dialog.locator("#discountValue").fill("20");
		await dialog.locator("#maxDiscountAmount").fill("15000");
		await dialog.locator("#minOrderAmount").fill("50000");
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();
		await expect(dialog).toBeHidden();
		expect(api.promotionBodies).toEqual([
			{
				name: "Capped",
				discountType: "percentage",
				discountValue: 20,
				maxDiscountAmount: 15000,
				minOrderAmount: 50000,
				isActive: true,
			},
		]);
		await expect(
			page.locator("table").getByText("Maks: Rp 15.000"),
		).toBeVisible();

		// fixed type hides the cap field and never sends it
		await page.getByRole("button", { name: "Tambah Promosi" }).click();
		await dialog.locator("#name").fill("Fixed");
		await dialog.getByRole("combobox", { name: "Tipe Diskon" }).click();
		await page.getByRole("option", { name: "Nominal Tetap" }).click();
		await expect(dialog.locator("#maxDiscountAmount")).toHaveCount(0);
		await dialog.locator("#discountValue").fill("5000");
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();
		await expect(dialog).toBeHidden();
		expect(api.promotionBodies[1]).toEqual({
			name: "Fixed",
			discountType: "fixed",
			discountValue: 5000,
			minOrderAmount: 0,
			isActive: true,
		});
	});

	test("table has no Cakupan or Periode column", async ({ page }) => {
		await mockApi(page, { signedInAs: "manager", promotions: [PROMO] });
		await page.goto("/id/promotions");
		await expect(
			page.locator("table").getByText("Diskon Akhir Tahun"),
		).toBeVisible();
		await expect(
			page.getByRole("columnheader").allTextContents(),
		).resolves.toEqual(["Nama Promosi", "Diskon", "Status", "Aksi"]);
		await expect(page.getByText("ORDER")).toHaveCount(0);
	});

	test("edit: form pre-filled, PUT sends only the changed field", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "manager",
			promotions: [PROMO],
		});
		await page.goto("/id/promotions");
		await page
			.locator("table")
			.getByRole("button", { name: "Buka menu" })
			.click();
		await page.getByRole("menuitem", { name: "Ubah" }).click();

		const dialog = page.getByRole("dialog", { name: "Edit Promosi" });
		await expect(dialog.locator("#name")).toHaveValue("Diskon Akhir Tahun");
		await expect(dialog.locator("#discountValue")).toHaveValue("10");
		await expect(dialog.locator("#maxDiscountAmount")).toHaveValue("5000");
		await expect(dialog.locator("#minOrderAmount")).toHaveValue("20000");

		await dialog.locator("#discountValue").fill("15");
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();
		await expect(dialog).toBeHidden();
		expect(api.promotionPuts).toEqual([
			{ id: "pr-1", body: { discountValue: 15 } },
		]);
		await expect(page.locator("table").getByText("15%")).toBeVisible();
		await expect(
			page.getByText("Promosi berhasil diperbarui", { exact: true }),
		).toHaveCount(1);
	});

	test("edit: clearing the cap sends null", async ({ page }) => {
		const api = await mockApi(page, {
			signedInAs: "manager",
			promotions: [PROMO],
		});
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Buka menu" }).click();
		await page.getByRole("menuitem", { name: "Ubah" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#maxDiscountAmount").fill("0");
		await dialog.getByRole("button", { name: "Simpan Promosi" }).click();
		await expect(dialog).toBeHidden();
		expect(api.promotionPuts[0].body).toEqual({ maxDiscountAmount: null });
		await expect(page.getByText("Maks:")).toHaveCount(0);
	});

	test("active toggle: PUT {isActive}, disabled while pending, one request on double click", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "manager",
			promotions: [PROMO],
		});
		// hold the PUT until released: a timer can expire before the assertions run
		let release = () => {};
		const gate = new Promise<void>((r) => {
			release = r;
		});
		await page.route("**/api/v1/promotions/pr-1", async (route) => {
			if (route.request().method() === "PUT") await gate;
			await route.fallback();
		});
		await page.goto("/id/promotions");
		const toggle = page.getByRole("switch", {
			name: "Aktifkan promosi Diskon Akhir Tahun",
		});
		await expect(toggle).toBeChecked();
		await toggle.dblclick({ force: true });
		await expect(toggle).toBeDisabled();
		await expect(toggle).toBeChecked();
		release();
		await expect(toggle).not.toBeChecked();
		await expect(toggle).toBeEnabled();
		expect(api.promotionPuts).toEqual([
			{ id: "pr-1", body: { isActive: false } },
		]);
		await expect(
			page.getByText("Promosi berhasil diperbarui", { exact: true }),
		).toHaveCount(1);
	});

	test("active toggle: API error shows one toast and the switch stays", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "manager", promotions: [PROMO] });
		await page.route("**/api/v1/promotions/pr-1", (route) =>
			route.request().method() === "PUT"
				? route.fulfill({
						status: 400,
						contentType: "application/json",
						body: JSON.stringify({ success: false, message: "Server says no" }),
					})
				: route.fallback(),
		);
		await page.goto("/id/promotions");
		const toggle = page.getByRole("switch", {
			name: "Aktifkan promosi Diskon Akhir Tahun",
		});
		await toggle.click();
		await expect(page.getByText("Server says no")).toHaveCount(1);
		await expect(toggle).toBeChecked();
	});

	test("negative: percentage 101, zero and negative values are blocked in the form", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Tambah Promosi" }).click();
		const dialog = page.getByRole("dialog");
		const save = dialog.getByRole("button", { name: "Simpan Promosi" });
		await dialog.locator("#name").fill("Bad");

		await dialog.locator("#discountValue").fill("101");
		await expect(
			dialog.getByText("Diskon persentase maksimal 100"),
		).toBeVisible();
		await expect(save).toBeDisabled();
		await dialog.locator("#discountValue").fill("100");
		await expect(save).toBeEnabled();

		for (const v of ["0", "-5"]) {
			await dialog.locator("#discountValue").fill(v);
			await expect(
				dialog.getByText("Nilai diskon harus bilangan bulat lebih dari 0"),
			).toBeVisible();
			await expect(save).toBeDisabled();
		}

		await dialog.locator("#discountValue").fill("10");
		await dialog.locator("#minOrderAmount").fill("-1");
		await expect(
			dialog.getByText("Minimal pesanan harus bilangan bulat 0 atau lebih"),
		).toBeVisible();
		await expect(save).toBeDisabled();
		// fixed amounts may exceed 100
		await dialog.locator("#minOrderAmount").fill("0");
		await dialog.locator("#discountValue").fill("101");
		await dialog.getByRole("combobox", { name: "Tipe Diskon" }).click();
		await page.getByRole("option", { name: "Nominal Tetap" }).click();
		await expect(save).toBeEnabled();
		expect(api.promotionBodies).toEqual([]);
	});

	test("negative: double click on Simpan sends one request and one toast; 400 shows the server message once", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.route("**/api/v1/promotions", async (route) => {
			if (route.request().method() !== "POST") return route.fallback();
			await new Promise((r) => setTimeout(r, 300));
			await route.fallback();
		});
		await page.goto("/id/promotions");
		await page.getByRole("button", { name: "Tambah Promosi" }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Twice");
		await dialog.locator("#discountValue").fill("10");
		await dialog
			.getByRole("button", { name: "Simpan Promosi" })
			.dblclick({ force: true });
		await expect(dialog).toBeHidden();
		expect(api.promotionBodies).toHaveLength(1);
		await expect(
			page.getByText("Promosi berhasil dibuat", { exact: true }),
		).toHaveCount(1);

		// API 400: the sheet stays open with the server message once
		await page.unroute("**/api/v1/promotions");
		await page.route("**/api/v1/promotions", (route) =>
			route.request().method() === "POST"
				? route.fulfill({
						status: 400,
						contentType: "application/json",
						body: JSON.stringify({
							success: false,
							message: "Nama promosi sudah dipakai",
						}),
					})
				: route.fallback(),
		);
		await page.getByRole("button", { name: "Tambah Promosi" }).click();
		await dialog.locator("#name").fill("Dup");
		await dialog.locator("#discountValue").fill("10");
		await dialog
			.getByRole("button", { name: "Simpan Promosi" })
			.dblclick({ force: true });
		await expect(page.getByText("Nama promosi sudah dipakai")).toHaveCount(1);
		await expect(dialog).toBeVisible();
	});

	test("row switch has a 44px hit area at 375px", async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await mockApi(page, { signedInAs: "manager", promotions: [PROMO] });
		await page.goto("/id/promotions");
		const toggle = page.getByRole("switch");
		const box = await toggle.boundingBox();
		if (!box) throw new Error("switch not visible");
		const cx = box.x + box.width / 2;
		const cy = box.y + box.height / 2;
		// points 21px away from the centre still land on the switch
		for (const [dx, dy] of [
			[-21, 0],
			[21, 0],
			[0, -21],
			[0, 21],
		]) {
			const hit = await page.evaluate(
				([x, y]) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 80),
				[cx + dx, cy + dy],
			);
			expect(hit, `${dx},${dy}`).toContain('role="switch"');
		}
		await expect(page.getByText("Diskon Akhir Tahun").first()).toBeVisible();
	});

	test("edit drawer at 375px fills the screen and does not overflow", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await mockApi(page, { signedInAs: "admin", promotions: [PROMO] });
		await page.goto("/id/promotions");
		await page
			.locator(".md\\:hidden")
			.getByRole("button", { name: "Buka menu", exact: true })
			.click();
		await page.getByRole("menuitem", { name: "Ubah" }).click();
		const sheet = page.getByRole("dialog");
		await expect(async () => {
			const box = await sheet.boundingBox();
			expect(box?.x).toBe(0);
			expect(box?.width).toBe(375);
			const o = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
			expect(o).toBeLessThanOrEqual(0);
		}).toPass({ timeout: 5000 });
		for (const l of ["Nilai Diskon", "Maksimal Potongan", "Minimal Pesanan"]) {
			const box = await sheet.getByLabel(l).boundingBox();
			expect(box?.height).toBeGreaterThanOrEqual(44);
		}
	});
});
