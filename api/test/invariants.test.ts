import { describe, expect, it } from "vitest";

const ROUTE_SOURCES = import.meta.glob<string>("../src/routes/*.ts", {
	query: "?raw",
	import: "default",
	eager: true,
});

function routeFiles(): Array<{ name: string; lines: string[] }> {
	return Object.entries(ROUTE_SOURCES)
		.map(([filePath, content]) => ({
			name: filePath.split("/").pop() ?? filePath,
			lines: content.split("\n"),
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

// Known violations tracked for follow-up fixes (ratchet: only shrink).
const UNGUARDED_JSON_PARSE_BASELINE = ["settings.ts:90", "settings.ts:196"];
const DATE_ONLY_END_DATE_BASELINE = ["vouchers.ts:159"];

describe("API source invariants", () => {
	it("wraps every JSON.parse in api/src/routes/ inside a try block", () => {
		const violations: string[] = [];
		for (const file of routeFiles()) {
			file.lines.forEach((line, idx) => {
				if (!line.includes("JSON.parse(")) return;
				const window = file.lines
					.slice(Math.max(0, idx - 4), idx + 1)
					.join("\n");
				if (!window.includes("try {") && !window.includes("try{")) {
					violations.push(`${file.name}:${idx + 1}`);
				}
			});
		}
		expect(violations.sort()).toEqual(
			[...UNGUARDED_JSON_PARSE_BASELINE].sort(),
		);
	});

	it("handles date-only endDate through the end of day (86_400_000)", () => {
		const violations: string[] = [];
		for (const file of routeFiles()) {
			file.lines.forEach((line, idx) => {
				if (!/Date\.parse\([^)]*endDate\)/.test(line)) return;
				const window = file.lines
					.slice(idx, Math.min(file.lines.length, idx + 3))
					.join("\n");
				if (!window.includes("86_400_000")) {
					violations.push(`${file.name}:${idx + 1}`);
				}
			});
		}
		expect(violations.sort()).toEqual([...DATE_ONLY_END_DATE_BASELINE].sort());
	});
});
