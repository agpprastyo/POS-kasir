// @vitest-environment jsdom
import {
	focusManager,
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../http";

const m = vi.hoisted(() => ({
	pay: vi.fn(),
	list: vi.fn(),
	detail: vi.fn(),
	toastError: vi.fn(),
}));

vi.mock("../client", () => ({
	ordersApi: {
		ordersIdPayManualPost: m.pay,
		ordersGet: m.list,
		ordersIdGet: m.detail,
	},
}));
vi.mock("@/lib/auth/rbac", () => ({
	useRBAC: () => ({ canAccessApi: () => true }),
}));
vi.mock("@/lib/i18n", () => ({ default: { t: (k: string) => k } }));
vi.mock("@/lib/toast", () => ({
	toast: { error: m.toastError, success: vi.fn() },
}));

import {
	ORDERS_POLL_INTERVAL_MS,
	orderDetailQueryOptions,
	ordersListQueryOptions,
	useConfirmManualPaymentMutation,
	useOrdersListQuery,
} from "./orders";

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

beforeEach(() => {
	vi.resetAllMocks();
	onlineManager.setOnline(true);
	focusManager.setFocused(true);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	onlineManager.setOnline(true);
	focusManager.setFocused(true);
});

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

describe("orders HTTP polling (issue 672)", () => {
	it("PNTC: WS-P02 configures 15s polling, paused in background, keeps focus refetch", () => {
		const list = ordersListQueryOptions();
		expect(list.refetchInterval).toBe(ORDERS_POLL_INTERVAL_MS);
		expect(list.refetchIntervalInBackground).toBe(false);
		expect(list.refetchOnWindowFocus).toBe(true);

		const detail = orderDetailQueryOptions("o1");
		expect(detail.refetchInterval).toBe(ORDERS_POLL_INTERVAL_MS);
		expect(detail.refetchIntervalInBackground).toBe(false);
		expect(detail.refetchOnWindowFocus).toBe(true);
	});

	it("PNTC: WS-P02 polls when visible & online, pauses when hidden or offline", async () => {
		vi.useFakeTimers();
		m.list.mockResolvedValue({ data: { data: [] } });
		const qc = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		const wrapper = ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={qc}>{children}</QueryClientProvider>
		);

		renderHook(() => useOrdersListQuery(), { wrapper });
		await act(async () => {
			await vi.advanceTimersByTimeAsync(0);
		});
		expect(m.list).toHaveBeenCalledTimes(1);

		await act(async () => {
			await vi.advanceTimersByTimeAsync(ORDERS_POLL_INTERVAL_MS);
		});
		expect(m.list).toHaveBeenCalledTimes(2);

		// Hidden tab must pause polling.
		act(() => {
			focusManager.setFocused(false);
		});
		await act(async () => {
			await vi.advanceTimersByTimeAsync(ORDERS_POLL_INTERVAL_MS * 2);
		});
		expect(m.list).toHaveBeenCalledTimes(2);

		// Visible again, but offline must also pause polling.
		act(() => {
			focusManager.setFocused(true);
			onlineManager.setOnline(false);
		});
		await act(async () => {
			await vi.advanceTimersByTimeAsync(ORDERS_POLL_INTERVAL_MS * 2);
		});
		expect(m.list).toHaveBeenCalledTimes(2);
	});
});
