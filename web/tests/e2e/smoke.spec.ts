import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Smoke test", () => {
	test("loads the application and renders login or root page", async ({
		page,
	}) => {
		await mockApi(page);
		await page.goto("/");
		await expect(page).toHaveURL(/\/(en|id)?(\/login)?/);
		await expect(page.locator("body")).not.toBeEmpty();
	});
});
