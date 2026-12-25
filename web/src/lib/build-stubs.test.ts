import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ZOD_UNUSED_METHODS } from "../../vite.config";

// vite.config.ts stubs dead dependency code at build time (STUBS). Stubs that throw
// ("... is not bundled") must stay unreachable: this scans app sources for the features whose
// stubbed code paths they would hit. Add a pattern here when a throwing stub is added.
const FORBIDDEN: [RegExp, string][] = [
	[/\btoJSONSchema\b/, "zod toJSONSchema (stubbed)"],
	[/\bz\.lazy\b|\bz\.json\b/, "recursive zod schemas (memoizer stubbed)"],
	[
		/\b(?:useInfiniteQuery|useSuspenseInfiniteQuery|infiniteQueryOptions|fetchInfiniteQuery|prefetchInfiniteQuery|ensureInfiniteQueryData|InfiniteQueryObserver)\b/,
		"infinite queries (query-core infiniteQueryBehavior stubbed)",
	],
	[
		new RegExp(`\\.(?:${ZOD_UNUSED_METHODS.join("|")})\\(`),
		"zod method stripped by slimDeps (ZOD_UNUSED_METHODS)",
	],
];

function* sources(dir: string): Generator<string> {
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* sources(p);
		else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) yield p;
	}
}

describe("build stubs stay unreachable", () => {
	it("app sources avoid features backed by throwing stubs", () => {
		const hits: string[] = [];
		for (const root of ["src", "../shared/src"])
			for (const f of sources(root)) {
				const code = readFileSync(f, "utf8");
				for (const [re, why] of FORBIDDEN)
					if (re.test(code)) hits.push(`${f}: ${why}`);
			}
		expect(hits).toEqual([]);
	});
});
