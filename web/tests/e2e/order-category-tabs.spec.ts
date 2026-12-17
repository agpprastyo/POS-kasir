import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

const categories = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		id: i + 1,
		name: `Kategori ${String(i + 1).padStart(2, "0")}`,
		description: null,
	}));

test.describe("order category tabs", () => {
	test("PNTC ORD-P20: last of 12 categories is reachable on desktop and selectable", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const api = await mockApi(page, { signedInAs: "cashier" });
		const cats = categories(12);
		api.products = cats.map((c) => ({
			id: `c-${c.id}`,
			name: `Produk ${c.id}`,
			price: 1000,
			stock: 5,
			categories: [],
			categoryId: c.id,
		}));
		await page.route("**/categories*", (r) =>
			r.fulfill({ json: { data: cats } }),
		);
		await page.goto("/id/order");
		const list = page.getByRole("tablist").first();
		const last = page.getByRole("tab", { name: "Kategori 12" });
		await expect(last).toBeAttached();
		await page.screenshot({ path: "/tmp/opencode/w431/before.png" });
		const m = await list.evaluate((el) => ({
			overflows: el.scrollWidth > el.clientWidth,
			scrollbarWidth: getComputedStyle(el).scrollbarWidth,
		}));
		expect(m.overflows).toBe(true);
		expect(m.scrollbarWidth).not.toBe("none");
		await list.evaluate((el) => {
			el.scrollLeft = el.scrollWidth;
		});
		await expect(last).toBeInViewport({ ratio: 1 });
		await last.click();
		await expect(last).toHaveAttribute("data-state", "active");
		await page.screenshot({ path: "/tmp/opencode/w431/after.png" });
	});

	test("PNTC ORD-N26: few categories show no scrollbar", async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const api = await mockApi(page, { signedInAs: "cashier" });
		api.products = [1, 2].map((id) => ({
			id: `c-${id}`,
			name: `Produk ${id}`,
			price: 1000,
			stock: 5,
			categories: [],
			categoryId: id,
		}));
		await page.goto("/id/order");
		const list = page.getByRole("tablist").first();
		await expect(page.getByRole("tab", { name: "Minuman" })).toBeVisible();
		const m = await list.evaluate((el) => ({
			sw: el.scrollWidth,
			cw: el.clientWidth,
		}));
		expect(m.sw).toBeLessThanOrEqual(m.cw);
	});
});
