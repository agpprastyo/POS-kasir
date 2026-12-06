import { expect, test } from "@playwright/test";

test.describe("Smoke test", () => {
  test("loads the application and renders login or root page", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/(en|id)?(\/login)?/);
    await expect(page.locator("body")).not.toBeEmpty();
  });
});
