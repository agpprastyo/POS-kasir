import path from "node:path";
import { defineWorkersConfig, readD1Migrations } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig(async () => {
  const migrationsPath = path.join(__dirname, "drizzle");
  const migrations = await readD1Migrations(migrationsPath);

  return {
    test: {
      poolOptions: {
        workers: {
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: {
            bindings: {
              BETTER_AUTH_SECRET: "test-better-auth-secret-key-for-vitest-32chars",
              BETTER_AUTH_URL: "http://localhost:8787",
              TEST_MIGRATIONS: migrations,
            },
          },
        },
      },
    },
  };
});
