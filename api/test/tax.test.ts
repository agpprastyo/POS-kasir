import { DEFAULT_TAX_SETTINGS } from "@lokakas/shared";
import { describe, expect, it } from "vitest";
import { calculateTaxAndServiceCharge } from "../src/lib/tax";

describe("calculateTaxAndServiceCharge (#701)", () => {
	it("returns unchanged total when tax and service charge are disabled", () => {
		expect(calculateTaxAndServiceCharge(100000, DEFAULT_TAX_SETTINGS)).toEqual({
			subtotal: 100000,
			serviceChargeAmount: 0,
			taxAmount: 0,
			grandTotal: 100000,
		});
	});

	it("adds exclusive PPN 11% on top of subtotal + service charge", () => {
		const res = calculateTaxAndServiceCharge(100000, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: false,
			serviceChargeEnabled: true,
			serviceChargePercent: 5,
		});
		expect(res).toEqual({
			subtotal: 100000,
			serviceChargeAmount: 5000,
			taxAmount: 11550,
			grandTotal: 116550,
		});
	});

	it("extracts inclusive PPN 11% without inflating grandTotal", () => {
		const res = calculateTaxAndServiceCharge(111000, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: true,
			serviceChargeEnabled: false,
			serviceChargePercent: 0,
		});
		expect(res).toEqual({
			subtotal: 111000,
			serviceChargeAmount: 0,
			taxAmount: 11000,
			grandTotal: 111000,
		});
	});

	it("handles rounding after a fixed discount and clamps negative base to 0", () => {
		const res = calculateTaxAndServiceCharge(9999 - 5000, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: false,
			serviceChargeEnabled: false,
			serviceChargePercent: 0,
		});
		expect(res.taxAmount).toBe(550);
		expect(res.grandTotal).toBe(5549);

		const zero = calculateTaxAndServiceCharge(-1000, {
			enabled: true,
			taxRatePercent: 11,
			taxInclusive: false,
			serviceChargeEnabled: true,
			serviceChargePercent: 5,
		});
		expect(zero).toEqual({
			subtotal: 0,
			serviceChargeAmount: 0,
			taxAmount: 0,
			grandTotal: 0,
		});
	});
});
