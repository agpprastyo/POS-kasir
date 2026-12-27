// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	canManage: true,
	create: vi.fn(),
	update: vi.fn(),
	toastSuccess: vi.fn(),
	toastError: vi.fn(),
	methods: [
		{ id: 1, name: "Tunai", type: "cash", isActive: true, sortOrder: 0 },
		{
			id: 2,
			name: "Transfer BCA",
			type: "manual",
			isActive: false,
			sortOrder: 1,
			config: JSON.stringify({ instructions: "BCA 123456" }),
		},
	],
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@/lib/toast", () => ({
	toast: { success: m.toastSuccess, error: m.toastError },
}));
vi.mock("@/lib/api/query/payment-methods", () => ({
	usePaymentMethodsAdminQuery: () => ({
		data: m.methods,
		isLoading: false,
		isAllowed: m.canManage,
	}),
	usePaymentMethodsListQuery: () => ({
		data: m.methods.filter((x) => x.isActive),
		isLoading: false,
		isAllowed: true,
	}),
	useCreatePaymentMethodMutation: () => ({
		mutateAsync: m.create,
		isPending: false,
	}),
	useUpdatePaymentMethodMutation: () => ({
		mutateAsync: m.update,
		isPending: false,
	}),
	paymentKind: (method?: { type?: string } | null) =>
		method?.type === "cash" || method?.type === "qris" ? method.type : "manual",
	parsePaymentMethodConfig: (raw?: string | null) =>
		raw ? JSON.parse(raw) : {},
}));

import { PaymentMethodsCard } from "./PaymentMethodsCard";

if (typeof globalThis.ResizeObserver === "undefined") {
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	m.canManage = true;
});
afterEach(cleanup);

describe("PaymentMethodsCard (issue 225)", () => {
	it("shows active and inactive methods with instructions for managers", () => {
		render(<PaymentMethodsCard />);
		expect(screen.getByText("Tunai")).toBeTruthy();
		expect(screen.getByText("Transfer BCA")).toBeTruthy();
		expect(screen.getByText("BCA 123456")).toBeTruthy();
		expect(screen.getByText("settings.payment_methods.inactive")).toBeTruthy();
		expect(screen.getByTestId("payment-method-add-btn")).toBeTruthy();
	});

	it("toggles active status via switch", async () => {
		m.update.mockResolvedValue({});
		render(<PaymentMethodsCard />);
		const switches = screen.getAllByRole("switch");
		fireEvent.click(switches[1]);
		await vi.waitFor(() =>
			expect(m.update).toHaveBeenCalledWith({
				id: 2,
				data: { isActive: true },
			}),
		);
	});

	it("creates a new payment method from the dialog", async () => {
		m.create.mockResolvedValue({ id: 3, name: "QRIS Toko" });
		render(<PaymentMethodsCard />);
		fireEvent.click(screen.getByTestId("payment-method-add-btn"));
		fireEvent.change(
			screen.getByLabelText("settings.payment_methods.name_label"),
			{ target: { value: "QRIS Toko" } },
		);
		fireEvent.click(screen.getByText("settings.payment_methods.save"));
		await vi.waitFor(() =>
			expect(m.create).toHaveBeenCalledWith({
				name: "QRIS Toko",
				type: "manual",
				sortOrder: 0,
				isActive: true,
				config: null,
			}),
		);
	});

	it("hides management controls when user lacks settings.manage", () => {
		m.canManage = false;
		render(<PaymentMethodsCard />);
		expect(screen.queryByTestId("payment-method-add-btn")).toBeNull();
		expect(screen.queryByText("Transfer BCA")).toBeNull();
	});
});
