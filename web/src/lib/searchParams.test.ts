import { describe, expect, it } from "vitest";
import {
	enumSearch,
	numSearch,
	optEnumSearch,
	optNumSearch,
	strSearch,
} from "./searchParams";

describe("search param validators", () => {
	it("numSearch keeps finite numbers in range, else default", () => {
		expect(numSearch(3, 1)).toBe(3);
		expect(numSearch("3", 1)).toBe(1);
		expect(numSearch(undefined, 10, 1)).toBe(10);
		expect(numSearch(0, 10, 1)).toBe(10);
		expect(numSearch(101, 10, 1, 100)).toBe(10);
		expect(numSearch(Number.NaN, 1)).toBe(1);
	});
	it("optNumSearch drops non-numbers", () => {
		expect(optNumSearch(7)).toBe(7);
		expect(optNumSearch("7")).toBeUndefined();
		expect(optNumSearch(undefined)).toBeUndefined();
	});
	it("strSearch keeps only strings", () => {
		expect(strSearch("x")).toBe("x");
		expect(strSearch(1)).toBeUndefined();
	});
	it("enum helpers keep listed values only", () => {
		const vals = ["active", "trash"] as const;
		expect(enumSearch("trash", vals, "active")).toBe("trash");
		expect(enumSearch("nope", vals, "active")).toBe("active");
		expect(optEnumSearch("trash", vals)).toBe("trash");
		expect(optEnumSearch(undefined, vals)).toBeUndefined();
	});
});
