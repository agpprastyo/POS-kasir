import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/e2e",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: process.env.CI ? 1 : 2,
	reporter: "list",
	use: {
		baseURL: "http://localhost:4173",
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "chromium",
			// Contract specs run under playwright.contract.config.ts (real API, #249).
			testIgnore: ["**/turnstile.spec.ts", "**/contract/**"],
			use: { ...devices["Desktop Chrome"] },
		},
		{
			// build with a Turnstile site key (the widget script is mocked)
			name: "turnstile",
			testMatch: "**/turnstile.spec.ts",
			use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" },
		},
	],
	webServer: [
		{
			command: "bun run preview --port 4173",
			url: "http://localhost:4173",
			reuseExistingServer: !process.env.CI,
			timeout: 30_000,
		},
		{
			command: `${process.env.CI ? "" : "FAST_BUILD=1 "}VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA bunx vite build --outDir dist-turnstile && bunx vite preview --outDir dist-turnstile --port 4174`,
			url: "http://localhost:4174",
			reuseExistingServer: !process.env.CI,
			timeout: 120_000,
		},
	],
});
