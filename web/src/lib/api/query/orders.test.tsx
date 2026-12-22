// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({ pay: vi.fn(), toastError: vi.fn() }));

vi.mock("../client", () => ({ ordersApi: { ordersIdPayManualPost: m.pay } }));
vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({ canAccessApi: () => true }),
}));
vi.mock("@/lib/i18n", () => ({ default: { t: (k: string) => k } }));
vi.mock("@/lib/toast", () => ({
	toast: { error: m.toastError, success: vi.fn() },
}));

import { useConfirmManualPaymentMutation } from "./orders";

const pay = async (data: unknown) => {
	m.pay.mockRejectedValue(
		new HttpError("x", { status: 409, data, headers: {} }),
	);
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={new QueryClient()}>
			{children}
		</QueryClientProvider>
	);
	const { result } = renderHook(() => useConfirmManualPaymentMutation(), {
		wrapper,
	});
	await act(async () => {
		await result.current
			.mutateAsync({ id: "o1", body: { paymentMethodId: 1 } as never })
			.catch(() => {});
	});
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("manual pay 409 SHIFT_REQUIRED", () => {
	it("PNTC: SHF-N10 toasts the localized open-shift message, not the raw API text", async () => {
		await pay({
			success: false,
			message: "Open a shift before accepting cash payment",
			details: { code: "SHIFT_REQUIRED" },
		});
		expect(m.toastError).toHaveBeenCalledWith("order.errors.shift_required");
	});

	it("PNTC: SHF-N10 other 409s keep the API message", async () => {
		await pay({ success: false, message: "Insufficient stock" });
		expect(m.toastError).toHaveBeenCalledWith("Insufficient stock");
	});
});
