import {
	normalizePermissions,
	type Permission,
	permissions,
} from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";

const RESOURCES = ["product", "category", "customer", "promotion", "user"];
const WRITES = ["create", "update", "delete"];

// Oracle written from the rule text, not from the implementation: closure = input + read of each written resource.
const closure = (input: readonly Permission[]) => {
	const out = new Set<string>(input);
	for (const r of RESOURCES)
		if (WRITES.some((w) => input.includes(`${r}.${w}` as Permission)))
			out.add(`${r}.read`);
	return permissions.filter((p) => out.has(p));
};

// Deterministic PRNG so a failure reproduces.
let seed = 639;
const rand = () => {
	seed = (seed * 1664525 + 1013904223) >>> 0;
	return seed / 2 ** 32;
};
const samples: Permission[][] = Array.from({ length: 3000 }, () => {
	const density = rand();
	return permissions.filter(() => rand() < density);
});

describe("AUTH-P53 normalizePermissions (#639)", () => {
	it("result equals the closure of the input, never more", () => {
		for (const s of [[], [...permissions], ...samples])
			expect(normalizePermissions(s)).toEqual(closure(s));
	});

	it("is idempotent, order-insensitive and deduplicates", () => {
		for (const s of samples) {
			const n = normalizePermissions(s);
			expect(normalizePermissions(n)).toEqual(n);
			expect(normalizePermissions([...s, ...s].reverse())).toEqual(n);
		}
	});

	it("each write verb adds read of its own resource only", () => {
		for (const r of RESOURCES)
			for (const w of WRITES)
				expect(normalizePermissions([`${r}.${w}` as Permission])).toEqual(
					permissions.filter((p) => p === `${r}.read` || p === `${r}.${w}`),
				);
		expect(normalizePermissions(["pos.use", "report.view"])).toEqual([
			"pos.use",
			"report.view",
		]);
	});
});
