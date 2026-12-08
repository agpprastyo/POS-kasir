#!/usr/bin/env node
// Usage: node scripts/lhci-summary.mjs <dir with lhr-*.json>  -> markdown table (median-run: sorted by performance score).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const runs = readdirSync(dir)
	.filter((f) => /^lhr-.*\.json$/.test(f))
	.map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")))
	.sort(
		(a, b) => a.categories.performance.score - b.categories.performance.score,
	);
const med = runs[Math.floor(runs.length / 2)];
const a = med.audits;
console.log(
	`### Lighthouse ${med.requestedUrl} (median of ${runs.length}, mobile, slow 4G)`,
);
console.log("| Performance | LCP (ms) | TBT (ms) | CLS |\n|---|---|---|---|");
console.log(
	`| ${Math.round(med.categories.performance.score * 100)} | ${Math.round(a["largest-contentful-paint"].numericValue)} | ${Math.round(a["total-blocking-time"].numericValue)} | ${a["cumulative-layout-shift"].numericValue.toFixed(3)} |`,
);
