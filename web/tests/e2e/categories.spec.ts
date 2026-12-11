import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Category description (#223)", () => {
	test("table shows description column, truncated with title, dash when empty", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await expect(
			page.getByRole("columnheader", { name: "Deskripsi" }),
		).toBeVisible();
		const withDesc = page.getByRole("row", { name: /Minuman/ });
		await expect(withDesc.getByTitle("Kopi, teh, dan jus")).toBeVisible();
		await expect(
			page
				.getByRole("row", { name: /Makanan/ })
				.getByRole("cell")
				.nth(1),
		).toHaveText("-");
	});

	test("create sends trimmed description; empty sends null", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();

		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Snack");
		await dialog.locator("#description").fill("  Camilan ringan  ");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();

		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		await dialog.locator("#name").fill("Polos");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();

		expect(api.categoryBodies).toEqual([
			{
				method: "POST",
				body: { name: "Snack", description: "Camilan ringan" },
			},
			{ method: "POST", body: { name: "Polos", description: null } },
		]);
	});

	test("edit preloads description and clearing it sends null", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await page
			.getByRole("row", { name: /Minuman/ })
			.getByRole("button", { name: "Edit Detail" })
			.click();
		const dialog = page.getByRole("dialog");
		await expect(dialog.locator("#description")).toHaveValue(
			"Kopi, teh, dan jus",
		);
		await dialog.locator("#description").fill("");
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();
		expect(api.categoryBodies).toEqual([
			{ method: "PUT", body: { name: "Minuman", description: null } },
		]);
	});

	test("description input is capped at 200 chars", async ({ page }) => {
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await page.getByRole("button", { name: /Tambah Kategori/ }).click();
		const dialog = page.getByRole("dialog");
		await dialog.locator("#name").fill("Panjang");
		await dialog.locator("#description").pressSequentially("x".repeat(201));
		await expect(dialog.locator("#description")).toHaveValue("x".repeat(200));
		await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
		await expect(dialog).toBeHidden();
		expect(api.categoryBodies).toEqual([
			{
				method: "POST",
				body: { name: "Panjang", description: "x".repeat(200) },
			},
		]);
	});
});

// PNTC: PROD-P13, PROD-N10
const WIDTHS = [
	{ width: 1440, mode: "labeled" },
	{ width: 768, mode: "icon" },
	{ width: 375, mode: "menu" },
] as const;

test.describe("Category row actions (#222)", () => {
	for (const { width, mode } of WIDTHS) {
		test(`PROD-P13 row actions adapt: ${mode} at ${width}px`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 900 });
			const api = await mockApi(page, { signedInAs: "admin" });
			await page.goto("/id/settings");
			await page.getByRole("tab", { name: "Kategori" }).click();
			const row = page.getByRole("row", { name: /Minuman/ });
			const edit = row.getByRole("button", { name: "Edit Detail" });
			const del = row.getByRole("button", { name: "Hapus Kategori" });
			const menu = row.getByRole("button", { name: "Buka menu" });

			if (mode === "menu") {
				await expect(edit).toBeHidden();
				await expect(del).toBeHidden();
				const box = await menu.boundingBox();
				expect(box?.width).toBeGreaterThanOrEqual(44);
				expect(box?.height).toBeGreaterThanOrEqual(44);
				const vw = page.viewportSize()?.width ?? 0;
				expect(box?.x).toBeGreaterThanOrEqual(0);
				expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(vw);
				const scroll = await page
					.locator('[data-slot="table-container"]')
					.evaluate((c) => c.scrollWidth - c.clientWidth);
				expect(scroll).toBeLessThanOrEqual(0);
				await menu.click();
				await expect(
					page.getByRole("menuitem", { name: "Edit Detail" }),
				).toBeVisible();
				await expect(
					page.getByRole("menuitem", { name: "Hapus Kategori" }),
				).toBeVisible();
				await page.keyboard.press("Escape");
			} else {
				await expect(menu).toBeHidden();
				for (const b of [edit, del]) {
					await expect(b).toBeVisible();
					const box = await b.boundingBox();
					expect(box?.width).toBeGreaterThanOrEqual(44);
					expect(box?.height).toBeGreaterThanOrEqual(44);
					// icon-only keeps its name in aria-label; labeled shows it as text
					if (mode === "labeled") await expect(b).toContainText(/\S/);
					else await expect(b.locator("span")).toBeHidden();
				}
			}

			const overflow = await page.evaluate(() => ({
				page: document.documentElement.scrollWidth - innerWidth,
				table: (() => {
					const c = document.querySelector('[data-slot="table-container"]');
					return c ? c.scrollWidth - c.clientWidth : 0;
				})(),
			}));
			expect(overflow.page).toBeLessThanOrEqual(0);
			if (mode !== "menu") expect(overflow.table).toBeLessThanOrEqual(0);

			if (mode !== "menu") {
				await edit.click();
				await expect(page.getByRole("dialog").locator("#name")).toHaveValue(
					"Minuman",
				);
				await page.keyboard.press("Escape");
				await expect(page.getByRole("dialog")).toBeHidden();
				const req = page.waitForRequest(
					(r) => r.method() === "DELETE" && /\/categories\/\d+$/.test(r.url()),
				);
				await del.click();
				await page
					.getByRole("alertdialog")
					.getByRole("button", { name: "Hapus", exact: true })
					.click();
				await req;
				expect(api.categoryBodies.at(-1)?.method).toBe("DELETE");
			}
		});
	}

	test("PROD-N10 cancel delete sends no request", async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		const api = await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		const row = page.getByRole("row", { name: /Minuman/ });
		await row.getByRole("button", { name: "Hapus Kategori" }).click();
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Batal" })
			.click();
		await expect(page.getByRole("alertdialog")).toBeHidden();
		await expect(row).toBeVisible();
		expect(api.categoryBodies).toEqual([]);
	});
});
