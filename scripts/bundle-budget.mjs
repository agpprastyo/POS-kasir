#!/usr/bin/env node
// Usage: node scripts/bundle-budget.mjs <web|landing>   (run after `bun run build`)
// Reads <app>/dist, measures gzip (KB = 1000 bytes, same as Vite), compares to perf/budget.json.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = process.argv[2];
const budgets = JSON.parse(
	readFileSync(join(root, "perf/budget.json"), "utf8"),
);
const budget = budgets[app];
if (!budget) {
	console.error(`usage: bundle-budget.mjs <${Object.keys(budgets).join("|")}>`);
	process.exit(2);
}
const dist = join(root, app, "dist");
if (!existsSync(join(dist, "index.html"))) {
	console.error(`${dist}/index.html missing: build first`);
	process.exit(2);
}

const gz = (file) => gzipSync(readFileSync(file), { level: 9 }).length;
const walk = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
	);
const sum = (files) => files.reduce((n, f) => n + gz(f), 0);

const html = readFileSync(join(dist, "index.html"), "utf8");
const initial = new Set();
for (const m of html.matchAll(/<(?:script|link)\b[^>]*>/g)) {
	const tag = m[0];
	const isJs = /<script\b/.test(tag) || /rel="modulepreload"/.test(tag);
	const url = (tag.match(/\b(?:src|href)="([^"]+)"/) || [])[1];
	if (isJs && url?.endsWith(".js")) initial.add(join(dist, url));
}
const all = walk(dist);
const measured = {
	initialJsKb: sum([...initial]) / 1000,
	totalJsKb: sum(all.filter((f) => f.endsWith(".js"))) / 1000,
	cssKb: sum(all.filter((f) => f.endsWith(".css"))) / 1000,
};

let failed = false;
console.log(`bundle budget: ${app} (gzip KB)`);
for (const [key, value] of Object.entries(measured)) {
	const limit = budget.limit[key];
	const target = budget.target[key];
	const ok = value <= limit;
	failed ||= !ok;
	console.log(
		`${ok ? "ok  " : "FAIL"} ${key.padEnd(12)} ${value.toFixed(2).padStart(8)} / limit ${limit} (target ${target}${limit > target ? `, over by ${(limit - target).toFixed(1)}` : ""})`,
	);
}
process.exit(failed ? 1 : 0);
