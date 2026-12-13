// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CashierDetailView } from "@/lib/api/adapters";
import { CashierDetailReport } from "./CashierDetailReport";

afterEach(cleanup);

// PNTC: RPT-P07
describe("CashierDetailReport", () => {
	const data: CashierDetailView = {
		user_id: "u1",
		username: "Ani",
		daily: [
			{ date: "2026-04-11", order_count: 1, total_sales: 70000 },
			{ date: "2026-04-12", order_count: 2, total_sales: 30000 },
		],
		hourly: [{ hour: 10, label: "10:00", order_count: 2, total_sales: 30000 }],
		shifts: [
			{
				shift_id: "s1",
				cashier_name: "Ani",
				status: "closed",
				start_time: "2026-04-12T02:00:00Z",
				end_time: "2026-04-12T10:00:00Z",
				start_cash: 100000,
				expected_cash_end: 130000,
				actual_cash_end: 129000,
				cash_difference: -1000,
				order_count: 2,
				total_sales: 30000,
			},
			{
				shift_id: "s2",
				cashier_name: "Ani",
				status: "open",
				start_time: "2026-04-13T02:00:00Z",
				end_time: undefined,
				start_cash: 50000,
				expected_cash_end: undefined,
				actual_cash_end: undefined,
				cash_difference: undefined,
				order_count: 0,
				total_sales: 0,
			},
		],
	};
	const renderIt = (d: CashierDetailView | undefined, isLoading = false) =>
		render(
			<CashierDetailReport
				data={d}
				isLoading={isLoading}
				formatCurrency={(n) => `Rp${n}`}
				formatDate={(v) => v}
				t={(k: string) => k}
			/>,
		);

	it("shows daily trend, busiest hours and shift history with cash difference", () => {
		renderIt(data);
		for (const k of ["daily_trend", "busiest_hours", "shifts"])
			expect(screen.getByText(`reports.cashier_detail.${k}`)).toBeTruthy();
		// totals derived from the daily series: 100000 sales, 3 orders
		expect(screen.getByText("Rp100000")).toBeTruthy();
		expect(screen.getByText("Rp-1000")).toBeTruthy();
		expect(screen.getByText("closed")).toBeTruthy();
		expect(screen.getByText("open")).toBeTruthy();
	});

	it("empty shifts show the no-data row", () => {
		renderIt({ ...data, shifts: [] });
		expect(screen.getByText("common.no_data")).toBeTruthy();
	});
});
