import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            BETTER_AUTH_SECRET: "test-better-auth-secret-key-for-vitest-32chars",
            BETTER_AUTH_URL: "http://localhost:8787",
          },
        },
      },
    },
  },
});
