import type { Page } from "@playwright/test";
import { mockApi, USERS } from "./support/mock-api";
import { expect, test } from "./support/test";

// Runs against a build with VITE_TURNSTILE_SITE_KEY set (playwright.config.ts, project "turnstile").

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js*";
const FAKE_SCRIPT = `
window.__ts = { renders: 0, resets: 0, removes: 0, sitekey: null };
var n = 0, cb = null;
window.turnstile = {
	render: function (el, o) {
		window.__ts.renders++; window.__ts.sitekey = o.sitekey; cb = o.callback;
		el.setAttribute("data-fake-widget", "1");
		setTimeout(function () { cb("tok-" + ++n); }, 0);
		return "w1";
	},
	reset: function () { window.__ts.resets++; setTimeout(function () { cb("tok-" + ++n); }, 0); },
	remove: function () { window.__ts.removes++; },
};`;

async function setup(page: Page) {
	const scriptHits: string[] = [];
	await page.route(SCRIPT, (route) => {
		scriptHits.push(route.request().url());
		return route.fulfill({
			status: 200,
			contentType: "application/javascript",
			body: FAKE_SCRIPT,
		});
	});
	await mockApi(page);
	const signIns: { token: string | undefined }[] = [];
	return { scriptHits, signIns };
}

async function submit(page: Page, password = USERS.admin.password) {
	await page.locator("#email").fill(USERS.admin.email);
	await page.locator("#password").fill(password);
	await page.getByRole("button", { name: "Masuk" }).click();
}

test.describe("Turnstile on login", () => {
	test("AUTH-P09 loads the script on login only and sends the token header", async ({
		page,
	}) => {
		const { scriptHits } = await setup(page);
		const tokens: (string | undefined)[] = [];
		await page.route("**/api/auth/sign-in/email", (route) => {
			tokens.push(route.request().headers()["cf-turnstile-response"]);
			return route.fallback();
		});
		await page.goto("/id/login");
		await expect(page.getByTestId("turnstile")).toHaveAttribute(
			"data-fake-widget",
			"1",
		);
		expect(scriptHits).toHaveLength(1);
		expect(await page.evaluate(() => window.__ts.sitekey)).toBe(
			"1x00000000000000000000AA",
		);
		await submit(page);
		await expect(page).toHaveURL(/\/id$/);
		expect(tokens).toEqual(["tok-1"]);
	});

	test("AUTH-N15 keeps submit disabled until the widget gives a token", async ({
		page,
	}) => {
		await page.route(SCRIPT, (route) =>
			route.fulfill({
				status: 200,
				contentType: "application/javascript",
				body: FAKE_SCRIPT.replace('cb("tok-" + ++n)', "void 0"),
			}),
		);
		await mockApi(page);
		await page.goto("/id/login");
		await page.locator("#email").fill(USERS.admin.email);
		await page.locator("#password").fill(USERS.admin.password);
		await expect(page.getByRole("button", { name: "Masuk" })).toBeDisabled();
	});

	test("AUTH-N16 shows the verification message on 403 and resets the widget", async ({
		page,
	}) => {
		await setup(page);
		const tokens: (string | undefined)[] = [];
		await page.route("**/api/auth/sign-in/email", (route) => {
			tokens.push(route.request().headers()["cf-turnstile-response"]);
			return tokens.length === 1
				? route.fulfill({
						status: 403,
						contentType: "application/json",
						body: JSON.stringify({
							success: false,
							message: "Turnstile verification failed",
						}),
					})
				: route.fallback();
		});
		await page.goto("/id/login");
		await expect(page.getByTestId("turnstile")).toHaveAttribute(
			"data-fake-widget",
			"1",
		);
		await submit(page);
		await expect(
			page.locator("form").getByText("Verifikasi gagal"),
		).toBeVisible();
		await expect(page).toHaveURL(/\/id\/login$/);
		await expect.poll(() => page.evaluate(() => window.__ts.resets)).toBe(1);
		// fresh token after reset, retry succeeds
		await page.locator("#password").fill(USERS.admin.password);
		await page.getByRole("button", { name: "Masuk" }).click();
		await expect(page).toHaveURL(/\/id$/);
		expect(tokens).toEqual(["tok-1", "tok-2"]);
	});

	test("AUTH-N16 403 message is localized (en)", async ({ page }) => {
		await setup(page);
		await page.route("**/api/auth/sign-in/email", (route) =>
			route.fulfill({
				status: 403,
				contentType: "application/json",
				body: JSON.stringify({ message: "Turnstile verification failed" }),
			}),
		);
		await page.goto("/en/login");
		await expect(page.getByTestId("turnstile")).toHaveAttribute(
			"data-fake-widget",
			"1",
		);
		await page.locator("#email").fill(USERS.admin.email);
		await page.locator("#password").fill(USERS.admin.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await expect(
			page.locator("form").getByText("Verification failed. Reload"),
		).toBeVisible();
	});

	for (const [locale, button, text] of [
		["id", "Masuk", "Coba lagi dalam 42 detik"],
		["en", "Sign in", "Try again in 42 seconds"],
	] as const) {
		test(`AUTH-N17 shows the retry hint on 429 (${locale})`, async ({
			page,
		}) => {
			await setup(page);
			await page.route("**/api/auth/sign-in/email", (route) =>
				route.fulfill({
					status: 429,
					contentType: "application/json",
					headers: { "Retry-After": "42" },
					body: JSON.stringify({
						success: false,
						message: "Too many login attempts, please try again later",
					}),
				}),
			);
			await page.goto(`/${locale}/login`);
			await expect(page.getByTestId("turnstile")).toHaveAttribute(
				"data-fake-widget",
				"1",
			);
			await page.locator("#email").fill(USERS.admin.email);
			await page.locator("#password").fill(USERS.admin.password);
			await page.getByRole("button", { name: button }).click();
			await expect(page.locator("form").getByText(text)).toBeVisible();
			await expect(page).toHaveURL(new RegExp(`/${locale}/login$`));
		});
	}
});

declare global {
	interface Window {
		__ts: { renders: number; resets: number; removes: number; sitekey: string };
	}
}
