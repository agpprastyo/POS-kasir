#!/usr/bin/env node
import { execSync } from "node:child_process";

function run(cmd) {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

console.log("=== POS-Kasir Cloudflare Setup ===");
console.log("1. Creating D1 database, KV namespace, and R2 bucket (if not already created)...");

try {
  run("npx wrangler d1 create pos_kasir_db");
} catch {
  console.log("ℹ️  D1 database may already exist, continuing...");
}

try {
  run("npx wrangler kv namespace create KV");
} catch {
  console.log("ℹ️  KV namespace may already exist, continuing...");
}

try {
  run("npx wrangler r2 bucket create pos-kasir-assets");
} catch {
  console.log("ℹ️  R2 bucket may already exist, continuing...");
}

console.log("\n2. Applying local D1 migrations and seeding...");
run("npm run setup:local");

console.log("\n✅ Setup complete!");
console.log("Next steps:");
console.log("  - Update database_id & kv id in wrangler.jsonc if newly created");
console.log("  - Run: npx wrangler secret put BETTER_AUTH_SECRET");
console.log("  - Run: npm run deploy");
