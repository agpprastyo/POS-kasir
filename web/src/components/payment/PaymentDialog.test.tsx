// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	pay: vi.fn(),
	methods: [{ id: 1, name: "Tunai" }],
	toastError: vi.fn(),
	toastSuccess: vi.fn(),
	order: {
		id: "o1",
		status: "open",
		gross_total: 36000,
		discount_amount: 0,
		net_total: 36000,
	},
}));

vi.mock("sonner", () => ({
	toast: { error: m.toastError, success: m.toastSuccess },
}));
vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@/lib/printer", () => ({ printerService: {} }));
vi.mock("@/lib/api/query/settings", () => ({
	usePrinterSettingsQuery: () => ({ data: { auto_print: false } }),
}));
vi.mock("@/lib/api/query/payment-methods", () => ({
	usePaymentMethodsListQuery: () => ({ data: m.methods }),
	paymentKind: (n?: string) =>
		n === "Tunai" ? "cash" : n === "QRIS" ? "qris" : "manual",
}));
vi.mock("@/lib/api/query/orders", () => ({
	useCancelOrderMutation: () => ({ mutateAsync: vi.fn() }),
	useInitiateMidtransPaymentMutation: () => ({ mutateAsync: vi.fn() }),
	useOrderDetailQuery: () => ({ data: m.order, isLoading: false }),
	useConfirmManualPaymentMutation: () => ({
		mutateAsync: m.pay,
		isPending: false,
	}),
}));

import { PaymentDialog } from "./PaymentDialog";

const open = () =>
	render(<PaymentDialog open onOpenChange={vi.fn()} orderId="o1" />);
const typeCash = (v: string) =>
	fireEvent.change(
		screen.getByPlaceholderText("order.payment_dialog.enter_amount"),
		{
			target: { value: v },
		},
	);
const payBtn = () => screen.getByText("order.payment_dialog.pay");

beforeEach(() => {
	vi.resetAllMocks();
	m.methods = [{ id: 1, name: "Tunai" }];
});
afterEach(cleanup);

describe("PaymentDialog cash payment", () => {
	it("sends camelCase paymentMethodId/cashReceived without version and shows changeDue from the response", async () => {
		m.pay.mockResolvedValue({
			net_total: 36000,
			cash_received: 50000,
			change_due: 14000,
		});
		open();
		typeCash("50000");
		fireEvent.click(payBtn());
		await vi.waitFor(() => expect(m.pay).toHaveBeenCalled());

		expect(m.pay).toHaveBeenCalledWith({
			id: "o1",
			body: { paymentMethodId: 1, cashReceived: 50000 },
			idempotencyKey: expect.any(String),
		});
		const msg = m.toastSuccess.mock.calls[0][0] as string;
		expect(msg.replace(/\s/g, "")).toContain("14.000");
	});

	it("cash below total shows an error and never calls the API", async () => {
		open();
		typeCash("1000");
		fireEvent.click(payBtn());

		expect(m.toastError).toHaveBeenCalledWith("order.errors.cash_insufficient");
		expect(m.pay).not.toHaveBeenCalled();
	});

	it("pay button stays disabled until cash is entered", () => {
		open();
		expect((payBtn().closest("button") as HTMLButtonElement).disabled).toBe(
			true,
		);
	});

	it("shows the discount-unavailable note instead of a promo select", () => {
		open();
		expect(
			screen.getByText("order.payment_dialog.promo_unavailable"),
		).toBeTruthy();
		expect(screen.queryByRole("combobox")).toBeNull();
	});

	it("double click sends one payment request", async () => {
		m.pay.mockReturnValue(new Promise(() => {}));
		open();
		typeCash("50000");
		fireEvent.click(payBtn());
		fireEvent.click(payBtn());
		expect(m.pay).toHaveBeenCalledTimes(1);
	});
});

describe("PaymentDialog non-cash seed methods", () => {
	it("Transfer Bank confirms the net total without a cash input", async () => {
		m.methods = [{ id: 3, name: "Transfer Bank" }];
		m.pay.mockResolvedValue({ net_total: 36000 });
		open();
		expect(
			screen.queryByPlaceholderText("order.payment_dialog.enter_amount"),
		).toBeNull();
		fireEvent.click(screen.getByText("order.payment_dialog.confirm_payment"));
		await vi.waitFor(() => expect(m.pay).toHaveBeenCalled());
		expect(m.pay).toHaveBeenCalledWith({
			id: "o1",
			body: { paymentMethodId: 3, cashReceived: 36000 },
			idempotencyKey: expect.any(String),
		});
	});
});
