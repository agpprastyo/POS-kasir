import { activityAction } from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";
import en from "@/lib/locales/en.json";
import id from "@/lib/locales/id.json";
import { ACTIVITY_ACTIONS } from "./activity-logs";

// PNTC: LOG-W17
describe("activity action filter list", () => {
	it("matches the shared enum, DOWNLOAD included", () => {
		expect([...ACTIVITY_ACTIONS].sort()).toEqual(
			[...activityAction.options].sort(),
		);
		expect(ACTIVITY_ACTIONS).toContain("DOWNLOAD");
	});

	it.each([
		["en", en],
		["id", id],
	])("%s has a label for every action", (_, locale) => {
		for (const a of ACTIVITY_ACTIONS)
			expect(locale.activity_logs.actions).toHaveProperty(a);
	});
});
