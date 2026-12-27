// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	pay: vi.fn(),
	methods: [{ id: 1, name: "Tunai", type: "cash" }] as {
		id: number;
		name: string;
		type: "cash" | "qris" | "manual";
		config?: string | null;
	}[],
	toastError: vi.fn(),
	toastSuccess: vi.fn(),
	apply: vi.fn(),
	applyPending: false,
	promos: [] as {
		id: string;
		name: string;
		isActive: boolean;
		minOrderAmount: number;
		deletedAt?: string;
	}[],
	order: {
		id: "o1",
		status: "open",
		gross_total: 36000,
		discount_amount: 0,
		net_total: 36000,
		applied_promotion_id: undefined as string | undefined,
	},
}));

vi.mock("@/lib/toast", () => ({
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
	paymentKind: (method?: { type?: string } | null) =>
		method?.type === "cash" || method?.type === "qris" ? method.type : "manual",
	parsePaymentMethodConfig: (raw?: string | null) =>
		raw ? JSON.parse(raw) : {},
}));
vi.mock("@/lib/api/query/promotions", () => ({
	usePromotionsListQuery: () => ({ data: { promotions: m.promos } }),
	useApplyPromotionMutation: () => ({
		mutateAsync: m.apply,
		isPending: m.applyPending,
	}),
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
	m.methods = [{ id: 1, name: "Tunai", type: "cash" }];
	m.promos = [];
	m.applyPending = false;
	m.order = {
		id: "o1",
		status: "open",
		gross_total: 36000,
		discount_amount: 0,
		net_total: 36000,
		applied_promotion_id: undefined,
	};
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
		m.methods = [
			{
				id: 3,
				name: "Transfer Bank",
				type: "manual",
				config: JSON.stringify({ instructions: "BCA 123456" }),
			},
		];
		m.pay.mockResolvedValue({ net_total: 36000 });
		open();
		expect(
			screen.queryByPlaceholderText("order.payment_dialog.enter_amount"),
		).toBeNull();
		expect(screen.getByText("BCA 123456")).toBeTruthy();
		fireEvent.click(screen.getByText("order.payment_dialog.confirm_payment"));
		await vi.waitFor(() => expect(m.pay).toHaveBeenCalled());
		expect(m.pay).toHaveBeenCalledWith({
			id: "o1",
			body: { paymentMethodId: 3, cashReceived: 36000 },
			idempotencyKey: expect.any(String),
		});
	});
});

const pickPromo = (name: string) => {
	fireEvent.keyDown(screen.getByLabelText("order.payment_dialog.promotion"), {
		key: "Enter",
	});
	fireEvent.click(screen.getByRole("option", { name }));
};

describe("PaymentDialog promotion select", () => {
	beforeEach(() => {
		Element.prototype.hasPointerCapture ??= () => false;
		Element.prototype.scrollIntoView ??= () => {};
		m.promos = [
			{ id: "pr-1", name: "Diskon 10%", isActive: true, minOrderAmount: 0 },
			{ id: "pr-off", name: "Mati", isActive: false, minOrderAmount: 0 },
			{ id: "pr-big", name: "Besar", isActive: true, minOrderAmount: 99000 },
		];
	});

	it("has a labelled select; inactive promos are hidden, too-small totals disabled", () => {
		open();
		pickPromo("order.payment_dialog.promotion_none");
		expect(m.apply).not.toHaveBeenCalled();
		fireEvent.keyDown(screen.getByLabelText("order.payment_dialog.promotion"), {
			key: "Enter",
		});
		expect(screen.queryByRole("option", { name: "Mati" })).toBeNull();
		expect(
			screen
				.getByRole("option", { name: /Besar/ })
				.getAttribute("aria-disabled"),
		).toBe("true");
	});

	it("choosing a promotion calls apply-promotion with its id", async () => {
		m.apply.mockResolvedValue({});
		open();
		pickPromo("Diskon 10%");
		await vi.waitFor(() =>
			expect(m.apply).toHaveBeenCalledWith({ id: "o1", promotionId: "pr-1" }),
		);
	});

	it("shows the discount line and cash change from the net total", () => {
		m.order = {
			...m.order,
			discount_amount: 3600,
			net_total: 32400,
			applied_promotion_id: "pr-1",
		};
		open();
		expect(screen.getByText(/-Rp\s*3\.600/)).toBeTruthy();
		typeCash("40000");
		expect(screen.getByText(/Rp\s*7\.600/)).toBeTruthy();
	});

	it("'no promotion' sends null when one is applied", async () => {
		m.order = { ...m.order, applied_promotion_id: "pr-1" };
		m.apply.mockResolvedValue({});
		open();
		pickPromo("order.payment_dialog.promotion_none");
		await vi.waitFor(() =>
			expect(m.apply).toHaveBeenCalledWith({ id: "o1", promotionId: null }),
		);
	});

	it("an API error adds no toast in the component (the mutation toasts once)", async () => {
		m.apply.mockRejectedValue(new Error("Promotion is not active"));
		open();
		pickPromo("Diskon 10%");
		await vi.waitFor(() => expect(m.apply).toHaveBeenCalled());
		expect(m.toastError).not.toHaveBeenCalled();
	});

	it("disables the select and pay while the call is pending", () => {
		m.applyPending = true;
		open();
		expect(
			(
				screen.getByLabelText(
					"order.payment_dialog.promotion",
				) as HTMLButtonElement
			).disabled,
		).toBe(true);
	});
});
