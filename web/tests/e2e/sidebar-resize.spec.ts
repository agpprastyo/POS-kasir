import { mockApi } from "./support/mock-api";
import { expect, type Page, test } from "./support/test";

// Resizable sidebar (#215): drag handle, 200-400px clamp, persisted width, arrow keys.
const KEY = "sidebar-width";

async function open(page: Page, width = 1440) {
	await page.setViewportSize({ width, height: 900 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id");
	const handle = page.getByRole("separator", { name: "Ubah lebar sidebar" });
	await expect(handle).toBeVisible();
	return handle;
}

const widthOf = async (page: Page) =>
	Math.round(
		(await page.locator("div.hidden.md\\:block").first().boundingBox())
			?.width ?? 0,
	);

async function dragTo(page: Page, x: number) {
	const box = await page
		.getByRole("separator", { name: "Ubah lebar sidebar" })
		.boundingBox();
	if (!box) throw new Error("no handle");
	const y = box.y + box.height / 2;
	await page.mouse.move(box.x + box.width / 2, y);
	await page.mouse.down();
	await page.mouse.move(x, y, { steps: 5 });
	await page.mouse.up();
}

test("default width unchanged: 280 at lg, 220 at md", async ({ page }) => {
	await open(page);
	expect(await widthOf(page)).toBe(280);
	await page.setViewportSize({ width: 768, height: 900 });
	await expect.poll(() => widthOf(page)).toBe(220);
});

test("handle is an accessible vertical separator", async ({ page }) => {
	const handle = await open(page);
	await expect(handle).toHaveAttribute("aria-orientation", "vertical");
	await expect(handle).toHaveAttribute("aria-valuemin", "200");
	await expect(handle).toHaveAttribute("aria-valuemax", "400");
	await expect(handle).toHaveAttribute("aria-valuenow", "280");
	await handle.focus();
	await expect(handle).toBeFocused();
});

test("drag changes width, reload keeps it", async ({ page }) => {
	await open(page);
	await dragTo(page, 340);
	await expect.poll(() => widthOf(page)).toBe(340);
	expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe("340");
	await page.reload();
	await expect(
		page.getByRole("separator", { name: "Ubah lebar sidebar" }),
	).toHaveAttribute("aria-valuenow", "340");
	expect(await widthOf(page)).toBe(340);
});

test("drag clamps to min 200 and max 400", async ({ page }) => {
	await open(page);
	await dragTo(page, 50);
	await expect.poll(() => widthOf(page)).toBe(200);
	await dragTo(page, 900);
	await expect.poll(() => widthOf(page)).toBe(400);
});

test("arrow keys resize, clamp at both ends", async ({ page }) => {
	const handle = await open(page);
	await handle.focus();
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => widthOf(page)).toBe(296);
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("ArrowLeft");
	await expect.poll(() => widthOf(page)).toBe(264);
	await page.keyboard.press("Home");
	await page.keyboard.press("ArrowLeft");
	await expect.poll(() => widthOf(page)).toBe(200);
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowRight");
	await expect.poll(() => widthOf(page)).toBe(400);
	await expect(handle).toHaveAttribute("aria-valuenow", "400");
});

test("invalid stored width is clamped, garbage ignored", async ({ page }) => {
	await open(page);
	await page.evaluate((k) => localStorage.setItem(k, "9999"), KEY);
	await page.reload();
	await expect.poll(() => widthOf(page)).toBe(400);
	await page.evaluate((k) => localStorage.setItem(k, "abc"), KEY);
	await page.reload();
	await expect.poll(() => widthOf(page)).toBe(280);
	expect(await widthOf(page)).toBe(280);
});

test("collapsed sidebar stays 80px, no handle; expand restores width", async ({
	page,
}) => {
	const handle = await open(page);
	await handle.focus();
	await page.keyboard.press("End");
	await expect.poll(() => widthOf(page)).toBe(400);
	await page.getByRole("button", { name: "Buka/tutup sidebar" }).click();
	await expect.poll(() => widthOf(page)).toBe(80);
	await expect(handle).toHaveCount(0);
	await page.getByRole("button", { name: "Buka/tutup sidebar" }).click();
	await expect.poll(() => widthOf(page)).toBe(400);
});

for (const width of [768, 1024, 1440]) {
	test(`no horizontal overflow at ${width}px with widest sidebar`, async ({
		page,
	}) => {
		const handle = await open(page, width);
		await handle.focus();
		await page.keyboard.press("End");
		await expect.poll(() => widthOf(page)).toBe(400);
		await expect(async () => {
			const o = await page.evaluate(() => ({
				doc: document.documentElement.scrollWidth,
				win: window.innerWidth,
				main: document.querySelector("main")?.scrollWidth ?? 0,
				mainClient: document.querySelector("main")?.clientWidth ?? 0,
			}));
			expect(o.doc).toBeLessThanOrEqual(o.win);
			expect(o.main).toBeLessThanOrEqual(o.mainClient);
		}).toPass({ timeout: 5000 });
	});
}

test("no handle below md", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await mockApi(page, { signedInAs: "admin" });
	await page.goto("/id");
	await expect(page.getByRole("separator")).toHaveCount(0);
});
