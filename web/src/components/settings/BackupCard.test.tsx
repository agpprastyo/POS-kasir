// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackupCard } from "./BackupCard";

const h = vi.hoisted(() => ({
	backups: [] as unknown[],
	save: vi.fn(),
}));

vi.mock("react-i18next", () => ({
	useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/query/backups", () => ({
	useBackupsQuery: () => ({ data: h.backups, isLoading: false }),
	useBackupSettingsQuery: () => ({
		data: { daily: 7, weekly: 4, monthly: 12 },
	}),
	useRunBackupMutation: () => ({ mutate: vi.fn(), isPending: false }),
	useDownloadBackupMutation: () => ({ mutate: vi.fn(), isPending: false }),
	useUpdateBackupSettingsMutation: () => ({
		mutate: h.save,
		isPending: false,
	}),
}));

afterEach(() => {
	cleanup();
	h.save.mockReset();
});

const saveBtn = () =>
	screen.getByRole("button", { name: "common.save" }) as HTMLButtonElement;
const daily = () => screen.getByLabelText("settings.backup.keep_daily");

describe("BackupCard", () => {
	// PNTC: BKP-P08
	it("BKP-P08 lists backups, saves only after a change", () => {
		h.backups = [
			{
				key: "k",
				kind: "weekly",
				date: "2026-12-13",
				size: 2048,
				uploadedAt: null,
			},
		];
		render(<BackupCard />);
		expect(screen.getByText("settings.backup.kind.weekly")).toBeTruthy();
		expect(screen.getByText("2 KB")).toBeTruthy();
		expect(
			screen.getAllByRole("button", { name: "settings.backup.download" })
				.length,
		).toBeGreaterThan(0);
		expect(saveBtn().disabled).toBe(true);
		fireEvent.change(daily(), { target: { value: "10" } });
		expect(saveBtn().disabled).toBe(false);
		fireEvent.click(saveBtn());
		expect(h.save.mock.calls[0][0]).toEqual({
			daily: 10,
			weekly: 4,
			monthly: 12,
		});
	});

	// PNTC: BKP-N06
	it("BKP-N06 empty state", () => {
		h.backups = [];
		render(<BackupCard />);
		expect(screen.getByText("settings.backup.table.empty")).toBeTruthy();
	});

	// PNTC: BKP-N07
	it("BKP-N07 366 or blank shows inline error and sends nothing", () => {
		h.backups = [];
		render(<BackupCard />);
		for (const v of ["366", ""]) {
			fireEvent.change(daily(), { target: { value: v } });
			expect(screen.getByRole("alert").textContent).toBe(
				"settings.backup.range_error",
			);
			expect(saveBtn().disabled).toBe(true);
			fireEvent.submit(saveBtn().closest("form") as HTMLFormElement);
			expect(h.save).not.toHaveBeenCalled();
		}
	});
});
