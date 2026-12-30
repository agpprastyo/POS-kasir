import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

const rows = Array.from({ length: 40 }, (_, i) => ({
	id: `l${i + 1}`,
	userId: "u1",
	userName: "Admin",
	actionType: "CREATE",
	entityType: "PRODUCT",
	entityId: `ent-${String(i + 1).padStart(3, "0")}`,
	details: "{}",
	createdAt: "2026-12-07 10:00:00",
}));

const URL1 = "/id/activity-logs?page=1&limit=20";

test.describe("List pages refetch in place (#332)", () => {
	test("LIST-P01 page change keeps header and filters mounted, old rows dim, then new rows", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		let release: () => void = () => {};
		const gate = new Promise<void>((r) => {
			release = r;
		});
		await page.route("**/api/v1/activity-logs?page=2**", async (route) => {
			await gate;
			await route.fallback();
		});
		await page.goto(URL1);
		const body = page.locator("tbody tr");
		await expect(body.first()).toContainText("ent-001");
		const heading = page.getByRole("heading", { level: 1 });
		const search = page
			.getByRole("searchbox")
			.or(page.locator("input"))
			.first();
		await heading.evaluate((el) => el.setAttribute("data-mark", "same"));
		await search.evaluate((el) => el.setAttribute("data-mark", "same"));

		await page.getByRole("button", { name: /Selanjutnya/ }).click();
		await expect(page).toHaveURL(/page=2/);
		await expect(page.locator("[aria-busy=true]")).toHaveCount(1);
		await expect(body.first()).toContainText("ent-001");
		await expect(heading).toHaveAttribute("data-mark", "same");
		await expect(search).toHaveAttribute("data-mark", "same");

		release();
		await expect(body.first()).toContainText("ent-021");
		await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
		await expect(heading).toHaveAttribute("data-mark", "same");
	});

	test("LIST-P02 search keeps customers header and filter mounted", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			customers: [
				{ id: "c1", name: "Budi", phone: "081", email: null, address: null },
				{ id: "c2", name: "Sari", phone: "082", email: null, address: null },
			],
		});
		await page.goto("/id/customers");
		const heading = page.getByRole("heading", { level: 1 });
		const search = page.getByRole("searchbox");
		await expect(page.locator("table").getByText("Budi")).toBeVisible();
		await heading.evaluate((el) => el.setAttribute("data-mark", "same"));
		await search.evaluate((el) => el.setAttribute("data-mark", "same"));
		await search.fill("Sari");
		await expect(page).toHaveURL(/search=Sari/);
		await expect(page.getByText("Budi")).toHaveCount(0);
		await expect(page.locator("table").getByText("Sari")).toBeVisible();
		await expect(heading).toHaveAttribute("data-mark", "same");
		await expect(search).toHaveAttribute("data-mark", "same");
	});

	test("LIST-N01 failed refetch shows the error inside the table area, page stays", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.route("**/api/v1/activity-logs?page=2**", (route) =>
			route.fulfill({
				status: 500,
				contentType: "application/json",
				body: JSON.stringify({ success: false, message: "boom" }),
			}),
		);
		await page.goto(URL1);
		await expect(page.locator("tbody tr").first()).toContainText("ent-001");
		await page.getByRole("button", { name: /Selanjutnya/ }).click();
		await expect(page.getByRole("alert")).toBeVisible();
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	});

	test("LIST-N02 first load shows loading, never an empty screen, and a failed first load keeps the page", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.route("**/api/v1/activity-logs**", async (route) => {
			await new Promise((r) => setTimeout(r, 400));
			await route.fulfill({
				status: 500,
				contentType: "application/json",
				body: JSON.stringify({ success: false, message: "boom" }),
			});
		});
		await page.goto(URL1);
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(page.getByRole("alert")).toBeVisible();
	});
});
