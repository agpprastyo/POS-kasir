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
			// decimal-lite.test.ts swaps decimal.js-light inside recharts' ESM build
			server: { deps: { inline: ["recharts"] } },
		},
	}),
);
