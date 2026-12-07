import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

test.describe("Dashboard", () => {
	test("renders with empty report data (mock returns {} for report routes)", async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id");
		await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
		await expect(page.getByText("Metode Pembayaran")).toBeVisible();
		await expect(page.locator(".recharts-responsive-container")).toHaveCount(2);
		expect(errors).toEqual([]);
		await expect(page.getByText("Something went wrong")).toHaveCount(0);
	});
});
