import { describe, expect, it } from "vitest";

const ROUTE_SOURCES = import.meta.glob<string>("../src/routes/*.ts", {
	query: "?raw",
	import: "default",
	eager: true,
});

const ALL_SRC_SOURCES = import.meta.glob<string>("../src/**/*.ts", {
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
		expect(violations).toEqual([]);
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
		expect(violations).toEqual([]);
	});

	it("does not silently clear parsed variables to null/undefined inside catch blocks", () => {
		const violations: string[] = [];
		for (const file of routeFiles()) {
			file.lines.forEach((line, idx) => {
				if (!/\bcatch\s*(\([^)]*\))?\s*\{/.test(line)) return;
				for (
					let j = idx + 1;
					j < Math.min(file.lines.length, idx + 4);
					j++
				) {
					const inner = file.lines[j] ?? "";
					if (/=\s*(null|undefined)\s*;/.test(inner)) {
						violations.push(`${file.name}:${j + 1}: ${inner.trim()}`);
						break;
					}
					if (inner.includes("}")) break;
				}
			});
		}
		expect(violations).toEqual([]);
	});

	it("updates usedCount whenever usageLimit is enforced in api/src/", () => {
		const allCode = Object.values(ALL_SRC_SOURCES).join("\n");
		const checksUsageLimit = /usageLimit/.test(allCode);
		const incrementsUsedCount = /usedCount\s*\+\s*1|used_count\s*\+\s*1/.test(
			allCode,
		);
		if (checksUsageLimit) {
			expect(incrementsUsedCount).toBe(true);
		}
	});
});
