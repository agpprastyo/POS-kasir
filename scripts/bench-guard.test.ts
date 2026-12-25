// Run: bun scripts/bench-guard.test.ts
import assert from "node:assert/strict";
import { benchTarget } from "./bench-guard";

for (const h of [
	"https://api.lokakas.id",
	"https://app.lokakas.id",
	"https://lokakas.id",
	"https://staging.lokakas.id",
	"https://staging-x.lokakas.id.evil.com",
	"https://staging-x.lokakas.id@evil.com",
]) {
	assert.equal(benchTarget(h).allowed, false, `must reject ${h}`);
}
assert.equal(benchTarget("https://staging-api.lokakas.id").allowed, true);
assert.equal(benchTarget("http://localhost:8787").allowed, true);
assert.equal(
	benchTarget("https://staging-api.lokakas.id").origin,
	"https://staging-app.lokakas.id",
);
console.log("bench-guard ok");
