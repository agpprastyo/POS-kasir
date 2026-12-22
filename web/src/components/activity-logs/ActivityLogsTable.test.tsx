// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import i18n from "i18next";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ActivityLogRow } from "@/lib/api/query/activity-logs";
import { loadLocale } from "@/lib/i18n";
import { ActivityLogsTable } from "./ActivityLogsTable";

afterEach(cleanup);
beforeAll(() => loadLocale("en"));

const row = (id: string, actionType: string): ActivityLogRow =>
	({
		id,
		actionType,
		userName: "u",
		userId: "00000000-0000",
		entityType: "REPORT",
		entityId: "e",
		createdAt: "2026-01-01T00:00:00Z",
	}) as unknown as ActivityLogRow;

describe("ActivityLogsTable action cell", () => {
	// PNTC: LOG-W17
	it("LOG-W17 shows the translated label, falls back to raw unknown action", () => {
		render(
			<ActivityLogsTable
				t={i18n.getFixedT("en")}
				logs={[row("1", "DOWNLOAD"), row("2", "SOMETHING_NEW")]}
				page={1}
				totalPages={1}
				onPageChange={() => {}}
			/>,
		);
		expect(screen.getByText("Download")).toBeTruthy();
		expect(screen.queryByText("DOWNLOAD")).toBeNull();
		expect(screen.getByText("SOMETHING_NEW")).toBeTruthy();
	});
});
