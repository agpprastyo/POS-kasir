// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConflictReviewDialog } from "./ConflictReviewDialog";
import { MAX_AGE_MS, type OutboxEntry } from "./outbox";

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
	initReactI18next: { type: "3rdParty", init: () => {} },
}));

afterEach(cleanup);

const makeEntry = (overrides: Partial<OutboxEntry> = {}): OutboxEntry => ({
	clientOrderId: "c-1",
	localRef: "OFF-101",
	userId: "u-1",
	createdAtClient: new Date().toISOString(),
	payload: {
		type: "dine_in",
		items: [{ productId: "p-1", quantity: 2 }],
		paymentMethodId: 1,
		cashReceived: 40000,
	},
	snapshot: {
		items: [{ name: "Es Kopi", quantity: 2, price: 15000 }],
		expectedTotal: 30000,
	},
	keys: { create: "k-create", pay: "k-pay" },
	state: "conflict",
	attempts: 3,
	nextAttemptAt: 0,
	conflict: {
		reason: "insufficient_stock",
		detail: "Stok Es Kopi kurang (sisa 1)",
		at: Date.now(),
	},
	...overrides,
});

describe("ConflictReviewDialog (issue 319)", () => {
	// PNTC: OFFL-P11
	it("OFFL-P11 lists conflicts with product/reason/detail, retries, and exports JSON", async () => {
		const entry = makeEntry();
		const onRetry = vi.fn(async () => {});
		const onExport = vi.fn();

		render(
			<ConflictReviewDialog
				onClose={vi.fn()}
				canDelete={true}
				loadEntries={async () => [entry]}
				onRetry={onRetry}
				onExport={onExport}
			/>,
		);

		expect(await screen.findByText("OFF-101")).toBeTruthy();
		expect(screen.getByText(/2x Es Kopi/)).toBeTruthy();
		expect(screen.getByText(/insufficient_stock/)).toBeTruthy();
		expect(screen.getByText(/Stok Es Kopi kurang/)).toBeTruthy();
		expect(screen.queryByTestId("stale")).toBeNull();

		fireEvent.click(
			screen.getByRole("button", { name: "offline.conflicts.export" }),
		);
		expect(onExport).toHaveBeenCalledWith([entry]);

		fireEvent.click(
			screen.getByRole("button", { name: "offline.conflicts.retry" }),
		);
		await waitFor(() => expect(onRetry).toHaveBeenCalledWith("c-1"));
	});

	// PNTC: OFFL-N28
	it("OFFL-N28 hides delete without order.cancel, requires inline confirm when allowed, and warns when > 23 h old", async () => {
		const stale = makeEntry({
			clientOrderId: "c-stale",
			localRef: "OFF-OLD",
			createdAtClient: new Date(Date.now() - MAX_AGE_MS - 60_000).toISOString(),
		});
		const onDelete = vi.fn(async () => {});
		const loadStale = async () => [stale];

		const { rerender } = render(
			<ConflictReviewDialog
				onClose={vi.fn()}
				canDelete={false}
				loadEntries={loadStale}
				onDelete={onDelete}
			/>,
		);

		expect(await screen.findByText("OFF-OLD")).toBeTruthy();
		expect(screen.getByText("offline.conflicts.stale_warning")).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "offline.conflicts.delete" }),
		).toBeNull();

		rerender(
			<ConflictReviewDialog
				onClose={vi.fn()}
				canDelete={true}
				loadEntries={loadStale}
				onDelete={onDelete}
			/>,
		);

		fireEvent.click(
			screen.getByRole("button", { name: "offline.conflicts.delete" }),
		);
		expect(onDelete).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole("button", { name: "offline.conflicts.confirm_delete" }),
		);
		await waitFor(() => expect(onDelete).toHaveBeenCalledWith("c-stale"));
	});
});
