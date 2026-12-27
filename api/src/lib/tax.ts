import type { TaxSettings } from "@lokakas/shared";

export interface TaxCalculation {
	subtotal: number;
	serviceChargeAmount: number;
	taxAmount: number;
	grandTotal: number;
}

/**
 * Computes service charge and tax (PPN) in whole Rupiah (`Math.round`).
 * - Order of calculation: discount is applied first (`subtotalAfterDiscount`).
 * - Service charge is calculated on `subtotalAfterDiscount` when enabled.
 * - Tax-exclusive: tax is added on top of `(subtotalAfterDiscount + serviceChargeAmount)`.
 * - Tax-inclusive: tax is extracted from `(subtotalAfterDiscount + serviceChargeAmount)` using
 *   `amount - Math.round(amount / (1 + rate))`, so `grandTotal` stays equal to the listed price + service charge.
 */
export function calculateTaxAndServiceCharge(
	subtotalAfterDiscount: number,
	settings: TaxSettings,
): TaxCalculation {
	const base = Math.max(0, Math.round(subtotalAfterDiscount));
	const serviceChargeAmount =
		settings.serviceChargeEnabled && settings.serviceChargePercent > 0
			? Math.round((base * settings.serviceChargePercent) / 100)
			: 0;
	const taxableBase = base + serviceChargeAmount;

	if (!settings.enabled || settings.taxRatePercent <= 0) {
		return {
			subtotal: base,
			serviceChargeAmount,
			taxAmount: 0,
			grandTotal: taxableBase,
		};
	}

	if (settings.taxInclusive) {
		const rate = settings.taxRatePercent / 100;
		const netBeforeTax = Math.round(taxableBase / (1 + rate));
		const taxAmount = taxableBase - netBeforeTax;
		return {
			subtotal: base,
			serviceChargeAmount,
			taxAmount,
			grandTotal: taxableBase,
		};
	}

	const taxAmount = Math.round((taxableBase * settings.taxRatePercent) / 100);
	return {
		subtotal: base,
		serviceChargeAmount,
		taxAmount,
		grandTotal: taxableBase + taxAmount,
	};
}
