import { mockApi } from "./support/mock-api";
import { expect, type Page, test } from "./support/test";

const rows = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		id: `c-${i}`,
		name: `Pelanggan ${String(i).padStart(4, "0")}`,
		phone: `0870${String(i).padStart(4, "0")}`,
	}));

const cart = (page: Page) => page.locator("div.lg\\:flex");
const picker = (page: Page) => cart(page).getByRole("combobox");

test.describe("order page customer picker (#573)", () => {
	test("CPICK-P01 CPICK-N02 narrows by typing, loads no full list, attaches the pick", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			customers: rows(2000),
		});
		await page.goto("/id/order");
		await picker(page).click();
		await expect(page.getByRole("option").nth(1)).toBeVisible();
		await expect(page.getByRole("option")).toHaveCount(21); // walk-in + limit 20
		await page.getByPlaceholder("Cari nama atau telepon...").fill("1");
		await page.getByPlaceholder("Cari nama atau telepon...").fill("08701999");
		await expect(
			page.getByRole("option", { name: /0001999|1999/ }),
		).toHaveCount(1);
		await page.getByRole("option", { name: /1999/ }).click();
		await expect(picker(page)).toContainText("Pelanggan 1999");

		expect(api.customerQueries.length).toBeGreaterThan(0);
		for (const q of api.customerQueries) expect(q.limit).toBe("20");
		expect(api.customerQueries.some((q) => q.q === "08701999")).toBe(true);
		expect(api.customerQueries.some((q) => q.q === "1")).toBe(false);

		await page
			.locator("div.cursor-pointer, div.cursor-not-allowed")
			.filter({ hasText: "Kopi Susu" })
			.click();
		await page.getByRole("button", { name: /^Bayar/ }).click();
		await expect(page.getByRole("dialog")).toBeVisible();
		expect(api.createOrderBodies[0]).toMatchObject({ customerId: "c-1999" });
	});

	test("CPICK-P02 keeps naming the selected customer outside the results", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier", customers: rows(300) });
		await page.goto("/id/order");
		await picker(page).click();
		await page.getByPlaceholder("Cari nama atau telepon...").fill("0150");
		await page.getByRole("option", { name: /0150/ }).click();
		await picker(page).click();
		await page.getByPlaceholder("Cari nama atau telepon...").fill("zzzz");
		await page.keyboard.press("Escape");
		await expect(picker(page)).toContainText("Pelanggan 0150");
	});

	test("CPICK-N01 CPICK-P03 empty state offers quick add and selects the new customer", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "manager",
			customers: rows(5),
		});
		await page.goto("/id/order");
		await picker(page).click();
		await page.getByPlaceholder("Cari nama atau telepon...").fill("zzzz");
		await expect(page.getByText("Pelanggan tidak ditemukan.")).toBeVisible();
		await page.getByRole("option", { name: "Tambah pelanggan baru" }).click();
		await page.getByLabel("Nama *").fill("Budi Baru");
		await page.getByRole("button", { name: "Tambah Pelanggan" }).click();
		await expect(picker(page)).toContainText("Budi Baru");
		expect(api.customerPosts).toHaveLength(1);
	});

	test("CPICK-N01 cashier sees the empty state without the add row", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier", customers: rows(5) });
		await page.goto("/id/order");
		await picker(page).click();
		await page.getByPlaceholder("Cari nama atau telepon...").fill("zzzz");
		await expect(page.getByText("Pelanggan tidak ditemukan.")).toBeVisible();
		await expect(page.getByText("Tambah pelanggan baru")).toHaveCount(0);
	});

	test("CPICK-P04 arrow keys scroll the active row into view, Enter picks, ArrowUp wraps", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier", customers: rows(40) });
		await page.goto("/id/order");
		await picker(page).click();
		const search = page.getByPlaceholder("Cari nama atau telepon...");
		await expect(page.getByRole("option")).toHaveCount(21);
		await search.focus();
		for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowDown");
		const tenth = page.getByRole("option").nth(10);
		await expect(tenth).toHaveAttribute("aria-selected", "true");
		await expect(tenth).toBeInViewport();
		await page.keyboard.press("Enter");
		await expect(picker(page)).toContainText("Pelanggan 0009");

		await picker(page).click();
		await expect(page.getByRole("option")).toHaveCount(21);
		await page.getByPlaceholder("Cari nama atau telepon...").focus();
		await page.keyboard.press("ArrowUp");
		const last = page.getByRole("option").last();
		await expect(last).toHaveAttribute("aria-selected", "true");
		await expect(last).toBeInViewport();
	});
});
