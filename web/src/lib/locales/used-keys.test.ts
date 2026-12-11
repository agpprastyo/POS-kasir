import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "./en.json";
import id from "./id.json";

// Literal keys only; template/variable keys are skipped. Add exceptions here.
const ALLOWLIST = new Set<string>([]);

const SRC = join(__dirname, "../..");
const CALL = /(?<![\w$.])(?:i18n(?:next)?\.)?t\(\s*(["'`])([^"'`$\n]+)\1/g;
const PLURAL = ["_zero", "_one", "_two", "_few", "_many", "_other"];

const files = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const p = join(dir, e.name);
		if (e.isDirectory()) return files(p);
		return /\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)
			? [p]
			: [];
	});

const has = (o: object, key: string): boolean => {
	let cur: unknown = o;
	for (const part of key.split(".")) {
		if (typeof cur !== "object" || cur === null || !(part in cur)) return false;
		cur = (cur as Record<string, unknown>)[part];
	}
	return cur !== undefined;
};

const exists = (o: object, key: string) =>
	has(o, key) || PLURAL.some((s) => has(o, key + s));

describe("locales", () => {
	it("every literal t() key exists in id.json and en.json", () => {
		const used = new Map<string, string>();
		for (const f of files(SRC)) {
			for (const m of readFileSync(f, "utf8").matchAll(CALL)) {
				used.set(m[2], f.slice(SRC.length + 1));
			}
		}
		expect(used.size).toBeGreaterThan(100);
		const missing = [...used]
			.filter(([k]) => !ALLOWLIST.has(k))
			.flatMap(([k, f]) =>
				[
					["id", id],
					["en", en],
				]
					.filter(([, o]) => !exists(o as object, k))
					.map(([l]) => `${l}: ${k} (${f})`),
			);
		expect(missing).toEqual([]);
	});
});
