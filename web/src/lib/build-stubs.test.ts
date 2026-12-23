import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// vite.config.ts stubs dead dependency code at build time (STUBS). Stubs that throw
// ("... is not bundled") must stay unreachable: this scans app sources for the features whose
// stubbed code paths they would hit. Add a pattern here when a throwing stub is added.
const FORBIDDEN: [RegExp, string][] = [
	[/\btoJSONSchema\b/, "zod toJSONSchema (stubbed)"],
	[/\bz\.lazy\b|\bz\.json\b/, "recursive zod schemas (memoizer stubbed)"],
	[
		/<LabelList\b|<(X|Y)Axis[^>]*\blabel=/,
		"recharts Label/LabelList/axis label (stubbed)",
	],
	[
		/\biconType=(?!["'{]*square)/,
		"recharts Legend iconType other than square (Symbols stubbed)",
	],
	[/\bsyncId=/, "recharts syncId (event emitter stubbed)"],
	[
		/<(Line|Area|Scatter)(\s+\w+=|\s*\/?>)/,
		"recharts Line/Area/Scatter (d3 curves stubbed)",
	],
	[
		/<ResponsiveContainer\b[^>]*\bdebounce\b/,
		"ResponsiveContainer debounce (throttle stub)",
	],
	[
		/\binterpolate(Hcl|Hsl|Lab|Rgb|Hue)\b|\bpiecewise\b/,
		"d3-interpolate color/piecewise (stubbed)",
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
