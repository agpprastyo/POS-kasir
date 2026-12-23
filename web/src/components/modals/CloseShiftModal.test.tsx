// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
	guard: vi.fn(),
	endShift: vi.fn(),
	toastError: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({ toast: { error: m.toastError } }));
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
			expect(m.toastError).toHaveBeenCalledWith("offline.guard_failed", {
				id: "guard-failed",
			}),
		);
		expect(m.endShift).not.toHaveBeenCalled();
	});

	// PNTC: OFFL-N26
	it("kept entries close the shift and warn that their cash is not expected", async () => {
		m.guard.mockResolvedValue({ blocking: 0, kept: 2 });
		submit();
		await vi.waitFor(() => expect(m.endShift).toHaveBeenCalled());
		expect(m.toastError).toHaveBeenCalledWith("offline.kept_shift");
	});
});
