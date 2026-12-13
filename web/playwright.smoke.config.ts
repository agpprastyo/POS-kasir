import { defineConfig, devices } from "@playwright/test";

// Post-deploy smoke against a real deployment (issue #198): no webServer, no
// mocks. SMOKE_BASE_URL points at staging (full flow, staging.spec.ts) or
// production (read-only, prod.spec.ts). Staging sits behind Cloudflare Access:
// the service-token headers (same secrets as scripts/bench-api.ts) go out with
// every request when both env vars are set.
const accessHeaders: Record<string, string> = {};
if (process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET) {
	accessHeaders["CF-Access-Client-Id"] = process.env.CF_ACCESS_CLIENT_ID;
	accessHeaders["CF-Access-Client-Secret"] =
		process.env.CF_ACCESS_CLIENT_SECRET;
}

export default defineConfig({
	testDir: "./tests/smoke",
	fullyParallel: false,
	workers: 1,
	retries: process.env.CI ? 1 : 0,
	reporter: "list",
	timeout: 120_000,
	expect: { timeout: 15_000 },
	use: {
		baseURL:
			process.env.SMOKE_BASE_URL ?? "https://staging-app-lokakas.agprastyo.com",
		extraHTTPHeaders: accessHeaders,
		trace: "on-first-retry",
		screenshot: "only-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
