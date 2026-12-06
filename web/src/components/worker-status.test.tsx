// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PromotionsTable } from "@/components/promotions/PromotionsTable";
import { TransactionTable } from "@/components/transactions/TransactionTable";

afterEach(cleanup);
const t = (k: string) => k;

describe("Worker data renders without crashing", () => {
	it("promotion without dates renders '-' instead of throwing", () => {
		render(
			<PromotionsTable
				// biome-ignore lint/suspicious/noExplicitAny: partial row
				promotions={[{ id: "p", name: "Promo", discount_value: 5 } as any]}
				t={t}
				onEdit={vi.fn()}
				onDelete={vi.fn()}
				isTrash={false}
			/>,
		);
		expect(screen.getByText("Promo")).toBeTruthy();
		expect(
			screen.getByText((c) => c.replace(/\s+/g, "") === "---"),
		).toBeTruthy();
	});

	const renderOrders = (status: string, is_paid: boolean) =>
		render(
			<TransactionTable
				orders={[{ id: "o", status, is_paid, items: [], queue_number: "A1" }]}
				isLoading={false}
				userMap={new Map()}
				mutatingOrderId={null}
				handleStatusUpdate={vi.fn()}
				handleOpenPayment={vi.fn()}
				handleOpenCancel={vi.fn()}
				handleOpenRefund={vi.fn()}
				canUpdateStatus
				canCancel
				canRefund
				canPay
				t={t}
			/>,
		);

	it("refunded order: labelled, no Bayar/unpaid badge", () => {
		renderOrders("refunded", false);
		expect(screen.getByText("transactions.status.refunded")).toBeTruthy();
		expect(screen.queryByText("transactions.actions_button.pay")).toBeNull();
		expect(screen.queryByText("transactions.status_badge.unpaid")).toBeNull();
	});

	it("ready order is still payable", () => {
		renderOrders("ready", false);
		expect(screen.getByText("transactions.actions_button.pay")).toBeTruthy();
	});
});
