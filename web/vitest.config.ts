import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
	viteConfig,
	defineConfig({
		test: {
			// Playwright suites (tests/e2e, tests/smoke) are not Vitest tests.
			exclude: [
				"**/node_modules/**",
				"**/dist/**",
				"tests/e2e/**",
				"tests/smoke/**",
			],
			passWithNoTests: true,
			// Cap forks locally so jsdom test processes do not saturate RAM.
			poolOptions: {
				forks: {
					maxForks: process.env.CI ? undefined : 2,
				},
			},
		},
	}),
);
