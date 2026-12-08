import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

const RADIX_A11Y =
	/requires a `?DialogTitle|Missing `?Description`? or `?aria-describedby/;

const FORMS: {
	name: string;
	path: string;
	tab?: string;
	open: RegExp;
	field: string;
}[] = [
	{
		name: "product",
		path: "/id/product",
		open: /Tambah Produk/,
		field: "#name",
	},
	{
		name: "category",
		path: "/id/settings",
		tab: "Kategori",
		open: /Tambah Kategori/,
		field: "#name",
	},
];

for (const form of FORMS) {
	test(`${form.name} form: right drawer, focus first field, Escape closes and returns focus, no Radix warning`, async ({
		page,
	}) => {
		const warnings: string[] = [];
		page.on("console", (m) => {
			if (m.type() === "error" || m.type() === "warning")
				warnings.push(m.text());
		});
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockApi(page, { signedInAs: "admin" });
		await page.goto(form.path);
		if (form.tab) await page.getByRole("tab", { name: form.tab }).click();
		const trigger = page.getByRole("button", { name: form.open });
		await trigger.click();

		const sheet = page.getByRole("dialog");
		await expect(sheet).toBeVisible();
		await expect(sheet).toHaveAttribute("data-slot", "sheet-content");
		await expect(sheet).toHaveAttribute("data-side", "right");
		await expect(sheet.locator(form.field)).toBeFocused();
		await expect(async () => {
			const box = await sheet.boundingBox();
			expect(box?.width).toBe(512);
			expect(box?.x).toBe(1440 - 512);
		}).toPass({ timeout: 5000 });

		await page.keyboard.press("Escape");
		await expect(sheet).toBeHidden();
		await expect(trigger).toBeFocused();
		expect(warnings.filter((w) => RADIX_A11Y.test(w))).toEqual([]);
	});
}

test("product form at 375px fills the screen width", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id/product");
	await page.getByRole("button", { name: /Tambah Produk/ }).click();
	const sheet = page.getByRole("dialog");
	await expect(async () => {
		const box = await sheet.boundingBox();
		expect(box?.x).toBe(0);
		expect(box?.width).toBe(375);
	}).toPass({ timeout: 5000 });
});

test("product edit: focus lands on name once a slow detail loads, and footer stays on the history tab", async ({
	page,
}) => {
	await mockApi(page, { signedInAs: "admin" });
	await page.route("**/api/v1/products/p-1", async (route) => {
		await new Promise((r) => setTimeout(r, 800));
		await route.fallback();
	});
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/id/product");
	await page.getByRole("button", { name: "Buka menu" }).first().click();
	await page.getByRole("menuitem", { name: "Edit Produk" }).click();

	const sheet = page.getByRole("dialog");
	await expect(sheet.locator("#name")).toHaveValue("Kopi Susu");
	await expect(sheet.locator("#name")).toBeFocused();

	await sheet.getByRole("tab", { name: "Riwayat" }).click();
	await expect(
		sheet.getByRole("button", { name: "Simpan Produk" }),
	).toBeVisible();
});
