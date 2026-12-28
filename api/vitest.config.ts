import path from "node:path";
import {
	defineWorkersConfig,
	readD1Migrations,
} from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
	const migrationsPath = path.join(__dirname, "drizzle");
	const migrations = await readD1Migrations(migrationsPath);

	return {
		test: {
			// Parallel Miniflare/workerd instances on CI can exceed the default 5s timeout on heavy suites.
			testTimeout: 15_000,
			// Cap workers locally to avoid spawning ~11 Miniflare/workerd instances on 16 GB machines.
			maxWorkers: process.env.CI ? undefined : 2,
			poolOptions: {
				workers: {
					wrangler: { configPath: "./wrangler.jsonc" },
					miniflare: {
						// Bundled wrangler 4.35 in vitest-pool-workers predates `ratelimits` (4.36), so declare it here.
						ratelimits: {
							// High limit (test only): the reports suite alone issues >120 requests
							// from one key in a minute; limiter behaviour is tested with fakes.
							RATE_LIMITER: { simple: { limit: 1000, period: 60 } },
							// High limit: many suites sign in from the same key; limiter behaviour is tested with fakes.
							LOGIN_LIMITER: { simple: { limit: 1000, period: 60 } },
						},
						bindings: {
							BETTER_AUTH_SECRET:
								"test-better-auth-secret-key-for-vitest-32chars",
							BETTER_AUTH_URL: "http://localhost:8787",
							MIDTRANS_SERVER_KEY: "test-midtrans-key",
							TEST_MIGRATIONS: migrations,
						},
					},
				},
			},
		},
	};
});
