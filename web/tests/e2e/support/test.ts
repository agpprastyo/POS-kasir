import { test as base, expect } from "@playwright/test";

/**
 * Shared `test`: every spec fails on an uncaught page error or when the app
 * error page (`[data-error-page]`) is on screen at the end of the test.
 */
export const test = base.extend<{ pageGuard: undefined }>({
	pageGuard: [
		async ({ page }, use) => {
			const errors: string[] = [];
			page.on("pageerror", (e) => errors.push(e.message));
			await use(undefined);
			expect(errors, "uncaught page errors").toEqual([]);
			if (!page.isClosed()) {
				await expect(
					page.locator("[data-error-page]"),
					"app error page is shown",
				).toHaveCount(0);
			}
		},
		{ auto: true },
	],
});

export type { Locator, Page } from "@playwright/test";
export { expect };
