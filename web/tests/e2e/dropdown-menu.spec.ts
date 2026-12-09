import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

for (const theme of ["light", "dark"]) {
	test(`category action menu has an opaque surface (${theme})`, async ({
		page,
	}) => {
		await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
		await page.setViewportSize({ width: 1440, height: 900 });
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/settings");
		await page.getByRole("tab", { name: "Kategori" }).click();
		await page.getByRole("button", { name: "Buka menu" }).first().click();

		const menu = page.getByRole("menu");
		await expect(menu).toBeVisible();
		await expect(menu).toHaveAttribute("data-slot", "dropdown-menu-content");
		const style = await menu.evaluate((el) => {
			const s = getComputedStyle(el);
			return { bg: s.backgroundColor, border: s.borderTopWidth };
		});
		expect(style.bg).not.toMatch(/^rgba\(0, 0, 0, 0\)$|^transparent$/);
		expect(style.border).toBe("1px");
	});
}
