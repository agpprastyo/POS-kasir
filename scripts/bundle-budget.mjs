#!/usr/bin/env node
// Usage: node scripts/bundle-budget.mjs <web|landing>   (run after `bun run build`)
// Reads <app>/dist, measures gzip (KB = 1000 bytes, same as Vite), compares to perf/budget.json.
// Exit 1 above a limit; at >= 97% of a limit (still passing) emit a ::warning:: and a step summary row.
// Self-check: node scripts/bundle-budget.mjs --self-test
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const WARN_AT = 0.97;
const status = (value, limit) =>
	value > limit ? "fail" : value >= limit * WARN_AT ? "warn" : "ok";

if (process.argv[2] === "--self-test") {
	assert.equal(status(96.9, 100), "ok");
	assert.equal(status(97, 100), "warn");
	assert.equal(status(100, 100), "warn");
	assert.equal(status(100.01, 100), "fail");
	console.log("bundle-budget self-test ok");
	process.exit(0);
}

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
const warned = [];
console.log(`bundle budget: ${app} (gzip KB)`);
for (const [key, value] of Object.entries(measured)) {
	const limit = budget.limit[key];
	const target = budget.target[key];
	const st = status(value, limit);
	failed ||= st === "fail";
	console.log(
		`${{ ok: "ok  ", warn: "WARN", fail: "FAIL" }[st]} ${key.padEnd(12)} ${value.toFixed(2).padStart(8)} / limit ${limit} (target ${target}${limit > target ? `, over by ${(limit - target).toFixed(1)}` : ""})`,
	);
	if (st === "warn") {
		const msg = `${app} ${key} ${value.toFixed(2)}/${limit} KB gzip (${((value / limit) * 100).toFixed(1)}% of limit)`;
		console.log(
			`::warning title=Bundle budget ${app}::${msg}. Open a trimming issue; limits never loosen.`,
		);
		warned.push(msg);
	}
}
if (warned.length && process.env.GITHUB_STEP_SUMMARY) {
	appendFileSync(
		process.env.GITHUB_STEP_SUMMARY,
		`### Bundle budget warning (>= ${WARN_AT * 100}% of limit)\n\n${warned.map((m) => `- ${m}`).join("\n")}\n\nOpen a trimming issue; limits never loosen.\n`,
	);
}
process.exit(failed ? 1 : 0);
