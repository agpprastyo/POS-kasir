import { describe, expect, it } from "vitest";
import {
	calculateGrossMargin,
	isLowMargin,
	recommendPriceForMargin,
} from "../src/lib/marginAnalysis";

describe("marginAnalysis", () => {
	it("calculates gross profit and margin percentage", () => {
		expect(calculateGrossMargin(20000, 12000)).toEqual({
			grossProfit: 8000,
			marginPercent: 40,
		});
		expect(calculateGrossMargin(0, 5000)).toEqual({
			grossProfit: -5000,
			marginPercent: 0,
		});
	});

	it("flags low margin products correctly", () => {
		expect(isLowMargin(10000, 9000, 20)).toBe(true);
		expect(isLowMargin(10000, 7000, 20)).toBe(false);
		expect(isLowMargin(0, 5000, 20)).toBe(false);
	});

	it("recommends selling price rounded up to nearest 100", () => {
		expect(recommendPriceForMargin(10000, 20)).toBe(12500);
		expect(recommendPriceForMargin(10000, 30)).toBe(14300);
		expect(recommendPriceForMargin(0, 20)).toBe(0);
		expect(recommendPriceForMargin(10000, 100)).toBe(0);
	});
});
