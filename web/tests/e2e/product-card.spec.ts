import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// Product card name (#230): full width, up to 2 lines, price on its own row below.
const NAME = "Kopi Susu Gula Aren Premium Edisi Spesial Botol Besar";

for (const width of [375, 768, 1440]) {
	test(`product card name is readable at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await mockApi(page, { signedInAs: "admin" });
		await page.route("**/api/v1/products", (route) =>
			route.request().method() === "GET"
				? route.fulfill({
						contentType: "application/json",
						body: JSON.stringify({
							data: [
								{
									id: "p-long",
									name: NAME,
									price: 15000,
									stock: 10,
									categoryId: null,
									costPrice: 0,
									imageUrl: null,
									deletedAt: null,
								},
							],
						}),
					})
				: route.fallback(),
		);
		await page.goto("/id/product");

		const name = page.getByRole("heading", { name: NAME });
		await expect(name).toBeVisible();
		await expect(name).toHaveAttribute("title", NAME);
		const price = page.getByText(/15\.000/).first();
		const [n, p] = await Promise.all([name.boundingBox(), price.boundingBox()]);
		if (!n || !p) throw new Error("no box");
		expect(p.y, "price below name").toBeGreaterThanOrEqual(n.y + n.height - 1);

		const m = await name.evaluate((el) => ({
			scroll: el.scrollWidth,
			client: el.clientWidth,
			parent: el.parentElement?.clientWidth ?? 0,
			lineHeight: Number.parseFloat(getComputedStyle(el).lineHeight),
			height: el.getBoundingClientRect().height,
			ellipsis: getComputedStyle(el).textOverflow,
		}));
		expect(m.scroll, "no horizontal overflow").toBeLessThanOrEqual(m.client);
		expect(m.client, "name spans the card width").toBe(m.parent);
		expect(m.ellipsis).not.toBe("ellipsis");
		expect(m.height, "2 lines at most").toBeLessThanOrEqual(
			m.lineHeight * 2 + 1,
		);
		expect(m.height, "wraps past one line").toBeGreaterThan(m.lineHeight + 1);

		expect(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= window.innerWidth,
			),
			"page does not scroll sideways",
		).toBe(true);
	});
}
