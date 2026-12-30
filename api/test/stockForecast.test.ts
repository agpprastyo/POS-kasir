import { describe, expect, it } from "vitest";
import {
	calculateDailySalesRate,
	estimateDaysOfStockLeft,
	isDeadStock,
	suggestRestockQty,
} from "../src/lib/stockForecast";

describe("stockForecast", () => {
	it("calculates daily sales rate", () => {
		expect(calculateDailySalesRate(30, 30)).toBe(1);
		expect(calculateDailySalesRate(0, 30)).toBe(0);
		expect(calculateDailySalesRate(10, 0)).toBe(0);
	});

	it("estimates days of stock left deterministically", () => {
		expect(estimateDaysOfStockLeft(20, 30, 30)).toBe(20);
		expect(estimateDaysOfStockLeft(0, 30, 30)).toBe(0);
		expect(estimateDaysOfStockLeft(10, 0, 30)).toBeNull();
	});

	it("suggests restock quantity for target coverage days", () => {
		expect(suggestRestockQty(5, 30, 30, 14)).toBe(9);
		expect(suggestRestockQty(20, 30, 30, 14)).toBe(0);
		expect(suggestRestockQty(5, 0, 30, 14)).toBe(0);
	});

	it("identifies dead stock when stock remains with zero sales", () => {
		expect(isDeadStock(5, 0)).toBe(true);
		expect(isDeadStock(0, 0)).toBe(false);
		expect(isDeadStock(5, 1)).toBe(false);
	});
});
