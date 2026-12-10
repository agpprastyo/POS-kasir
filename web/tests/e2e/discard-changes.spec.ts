import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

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
	{
		name: "promotion",
		path: "/id/promotions",
		open: /Tambah Promosi/,
		field: "#name",
	},
	{
		name: "customer",
		path: "/id/customers",
		open: /Tambah Pelanggan/,
		field: "#name",
	},
	{
		name: "user",
		path: "/id/users",
		open: /Tambah Pengguna/,
		field: "#username",
	},
];

for (const form of FORMS) {
	test.describe(`${form.name} form`, () => {
		test.beforeEach(async ({ page }) => {
			await page.setViewportSize({ width: 1440, height: 900 });
			await mockApi(page, { signedInAs: "admin" });
			await page.goto(form.path);
			if (form.tab) await page.getByRole("tab", { name: form.tab }).click();
			await page.getByRole("button", { name: form.open }).click();
			const sheet = page.getByRole("dialog");
			await expect(sheet.locator(form.field)).toBeFocused();
			// let the slide-in finish: the overlay is not clickable mid-animation
			await expect(async () => {
				expect((await sheet.boundingBox())?.x).toBe(1440 - 512);
			}).toPass({ timeout: 5000 });
		});

		// Outside the 512px drawer, on the overlay.
		const clickOutside = (page: import("./support/test").Page) =>
			page.mouse.click(100, 450);

		test("dirty + outside click asks, Keep editing stays open", async ({
			page,
		}) => {
			const sheet = page.getByRole("dialog");
			await sheet.locator(form.field).fill("x");
			await clickOutside(page);
			const confirm = page.getByRole("alertdialog");
			await expect(confirm).toContainText("Buang perubahan?");
			await confirm.getByRole("button", { name: "Lanjut mengedit" }).click();
			await expect(confirm).toBeHidden();
			await expect(sheet).toBeVisible();
			await expect(sheet.locator(form.field)).toHaveValue("x");
		});

		test("dirty + outside click, Discard closes", async ({ page }) => {
			await page.getByRole("dialog").locator(form.field).fill("x");
			await clickOutside(page);
			await page
				.getByRole("alertdialog")
				.getByRole("button", { name: "Buang", exact: true })
				.click();
			await expect(page.getByRole("dialog")).toBeHidden();
			await expect(page.getByRole("alertdialog")).toBeHidden();
		});

		test("dirty + Escape asks first", async ({ page }) => {
			await page.getByRole("dialog").locator(form.field).fill("x");
			await page.keyboard.press("Escape");
			await expect(page.getByRole("alertdialog")).toBeVisible();
			await expect(page.locator("[data-slot=sheet-content]")).toBeVisible();
		});

		test("clean + outside click closes at once", async ({ page }) => {
			await clickOutside(page);
			await expect(page.getByRole("dialog")).toBeHidden();
			await expect(page.getByRole("alertdialog")).toHaveCount(0);
		});

		test("dirty + Cancel closes without asking", async ({ page }) => {
			const sheet = page.getByRole("dialog");
			await sheet.locator(form.field).fill("x");
			await sheet.getByRole("button", { name: "Batal" }).click();
			await expect(sheet).toBeHidden();
			await expect(page.getByRole("alertdialog")).toHaveCount(0);
		});
	});
}

test("edit form pre-filled from the API is clean: outside click closes at once", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id/product/p-1");
	await page.getByRole("button", { name: "Edit Produk" }).click();
	const sheet = page.getByRole("dialog");
	await expect(sheet.locator("#name")).toHaveValue("Kopi Susu");
	await expect(async () => {
		expect((await sheet.boundingBox())?.x).toBe(1440 - 512);
	}).toPass({ timeout: 5000 });
	await page.mouse.click(100, 450);
	await expect(sheet).toBeHidden();
	await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("dirty + Escape twice: second Escape closes only the alert", async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id/customers");
	await page.getByRole("button", { name: /Tambah Pelanggan/ }).click();
	const sheet = page.getByRole("dialog");
	await sheet.locator("#name").fill("x");
	await page.keyboard.press("Escape");
	await expect(page.getByRole("alertdialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("alertdialog")).toBeHidden();
	await expect(page.locator("[data-slot=sheet-content]")).toBeVisible();
});
