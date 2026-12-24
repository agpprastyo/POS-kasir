// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	guard: vi.fn(),
	endShift: vi.fn(),
	toastError: vi.fn(),
	dismiss: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({
	toast: { error: m.toastError, dismiss: m.dismiss },
}));
vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@/offline/outbox", () => ({ guardCounts: m.guard }));
vi.mock("@/context/AuthContext", () => ({
	useAuth: () => ({ user: { id: "u1" } }),
}));
vi.mock("@/context/ShiftContext", () => ({
	useShiftContext: () => ({
		closeShiftModalOpen: true,
		setCloseShiftModalOpen: vi.fn(),
	}),
}));
vi.mock("@/hooks/useShift", () => ({
	useEndShift: () => ({ mutate: m.endShift, isPending: false }),
}));

import { CloseShiftModal } from "./CloseShiftModal";

const submit = () => {
	render(<CloseShiftModal />);
	fireEvent.click(screen.getByText("shift.close_modal.submit"));
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe("CloseShiftModal offline guard", () => {
	// PNTC: OFFL-N25
	it("a failing outbox read blocks the close and toasts", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		submit();
		await vi.waitFor(() =>
			expect(m.toastError).toHaveBeenCalledWith(
				"offline.guard_failed_shift",
				expect.objectContaining({ id: "guard-failed" }),
			),
		);
		expect(m.endShift).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N26
	it("kept entries close the shift and warn that their cash is not expected", async () => {
		m.guard.mockResolvedValue({ blocking: 0, kept: 2 });
		submit();
		await vi.waitFor(() => expect(m.endShift).toHaveBeenCalled());
		expect(m.toastError).toHaveBeenCalledWith("offline.kept_shift", {
			id: "kept-shift",
		});
	});

	// PNTC: OFFL-N25
	it("the toast action is an explicit second step that closes without the queue", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		submit();
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalled());
		expect(m.endShift).not.toHaveBeenCalled();
		m.toastError.mock.calls[0][1].action.onClick();
		expect(m.endShift).toHaveBeenCalledTimes(1);
	});

	// PNTC: OFFL-N25
	it("retry after a failed read toasts again under the same id", async () => {
		m.guard.mockRejectedValueOnce(new Error("idb"));
		m.guard.mockResolvedValue({ blocking: 1, kept: 0 });
		submit();
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1));
		fireEvent.click(screen.getByText("shift.close_modal.submit"));
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(2));
		expect(m.toastError.mock.calls[0][1]).toMatchObject({ id: "guard-failed" });
		expect(m.toastError.mock.calls[1][1]).toMatchObject({
			id: "shift-blocked",
		});
		expect(m.endShift).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N25
	it("a stale action is a no-op after a later guard found blocking sales", async () => {
		m.guard.mockRejectedValueOnce(new Error("idb"));
		m.guard.mockResolvedValue({ blocking: 1, kept: 0 });
		submit();
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1));
		const stale = m.toastError.mock.calls[0][1].action.onClick;
		fireEvent.click(screen.getByText("shift.close_modal.submit"));
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(2));
		expect(m.dismiss).toHaveBeenCalledWith("guard-failed");
		stale();
		expect(m.endShift).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N25
	it("a stale action is a no-op after cancel, and runs once when live", async () => {
		m.guard.mockRejectedValue(new Error("idb"));
		submit();
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1));
		const act = m.toastError.mock.calls[0][1].action.onClick;
		act();
		act();
		expect(m.endShift).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByText("common.cancel"));
		fireEvent.click(screen.getByText("shift.close_modal.submit"));
		await vi.waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(2));
		fireEvent.click(screen.getByText("common.cancel"));
		m.toastError.mock.calls[1][1].action.onClick();
		expect(m.endShift).toHaveBeenCalledTimes(1);
		expect(m.dismiss).toHaveBeenCalledWith("guard-failed");
	});

	// PNTC: OFFL-N25
	it("a failed chunk load of the outbox module fails closed with the toast", async () => {
		try {
			vi.doMock("@/offline/outbox", () => {
				throw new Error("Failed to fetch dynamically imported module");
			});
			submit();
			await vi.waitFor(() =>
				expect(m.toastError).toHaveBeenCalledWith(
					"offline.guard_failed_shift",
					expect.objectContaining({ id: "guard-failed" }),
				),
			);
			expect(m.endShift).not.toHaveBeenCalled();
		} finally {
			vi.doUnmock("@/offline/outbox");
		}
	});
});
