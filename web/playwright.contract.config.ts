import { defineConfig, devices } from "@playwright/test";

/**
 * Real-API contract project (#249), kept separate from the mock suite in
 * `playwright.config.ts` so CI for the mock suite stays fast. Starts a local
 * Worker (`wrangler dev`, local D1 migrated + seeded) plus a web build pointed
 * at that Worker via `VITE_API_BASE`/`VITE_AUTH_BASE`, then runs the specs in
 * `tests/e2e/contract/` with no route mocking.
 *
 * Against an already-running API (e.g. staging for #198) set
 * `CONTRACT_API_URL=https://…` (and `CONTRACT_ORIGIN` to an origin that API's
 * CORS allows): no local servers start, and the browser test is skipped
 * because no local web build points at it. The contract users/products from
 * `tests/e2e/contract/seed.sql` must exist there.
 */
const externalApi = process.env.CONTRACT_API_URL;
const API_PORT = 8787;
const WEB_PORT = 4175;

export default defineConfig({
	testDir: "./tests/e2e/contract",
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: 0,
	workers: 1,
	reporter: "list",
	timeout: 120_000,
	use: {
		baseURL: `http://localhost:${WEB_PORT}`,
		trace: "retain-on-failure",
	},
	projects: [
		{
			name: "contract",
			use: { ...devices["Desktop Chrome"] },
		},
	],
	webServer: externalApi
		? undefined
		: [
				{
					// Local Worker: migrate + seed local D1, then serve. `.dev.vars`
					// (gitignored) carries only the throwaway contract secret.
					command:
						"cd ../api && bunx wrangler d1 migrations apply pos_kasir_db --local && bunx wrangler d1 execute pos_kasir_db --local --file=./scripts/seed.sql && bunx wrangler d1 execute pos_kasir_db --local --file=../web/tests/e2e/contract/seed.sql && printf 'BETTER_AUTH_SECRET=contract-e2e-secret\\n' > .dev.vars && bunx wrangler dev --local --port 8787 --var CORS_ORIGIN:http://localhost:4175",
					url: `http://localhost:${API_PORT}/healthz`,
					reuseExistingServer: !process.env.CI,
					timeout: 180_000,
				},
				{
					command:
						"VITE_API_BASE=http://localhost:8787/api/v1 VITE_AUTH_BASE=http://localhost:8787/api/auth bunx vite build --outDir dist-contract && bunx vite preview --outDir dist-contract --port 4175 --strictPort",
					url: `http://localhost:${WEB_PORT}`,
					reuseExistingServer: !process.env.CI,
					timeout: 300_000,
				},
			],
});
