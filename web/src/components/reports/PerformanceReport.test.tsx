// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PerformanceReport } from "./PerformanceReport";

afterEach(cleanup);

// PNTC: RPT-P06
describe("PerformanceReport cashier columns", () => {
	const row = {
		user_id: "u1",
		username: "Ani",
		order_count: 2,
		total_sales: 30000,
		average_order_value: 15000,
		cancelled_count: 1,
		cancelled_percent: 25,
		refunded_count: 1,
		refunded_percent: 25,
		total_discount: 3000,
		cash_difference: -2000,
	};
	const renderIt = (cashierData: unknown[]) =>
		render(
			<PerformanceReport
				paymentsData={[]}
				cashierData={cashierData}
				isLoadingPayments={true}
				isLoadingCashier={false}
				formatCurrency={(n) => `Rp${n}`}
				t={(k: string) => k}
			/>,
		);

	it("shows order, average, cancelled/refunded with percent, discount and cash difference", () => {
		renderIt([row]);
		for (const k of [
			"avg_order",
			"cancelled",
			"refunded",
			"discount",
			"cash_difference",
		])
			expect(screen.getByText(`reports.performance.${k}`)).toBeTruthy();
		expect(screen.getByText("Rp15000")).toBeTruthy();
		expect(screen.getAllByText(/1\s*\(\s*25%\)/)).toHaveLength(2);
		expect(screen.getByText("Rp3000")).toBeTruthy();
		expect(screen.getByText("Rp-2000")).toBeTruthy();
	});

	it("open-shift-only cashier shows a dash, not 0, for cash difference", () => {
		renderIt([{ ...row, cash_difference: null }]);
		expect(screen.getByText("-")).toBeTruthy();
	});
});
