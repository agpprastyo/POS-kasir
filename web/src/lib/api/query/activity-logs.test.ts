import { activityAction, activityEntity } from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";
import en from "@/lib/locales/en.json";
import id from "@/lib/locales/id.json";
import { Route } from "@/routes/$locale/_dashboard.activity-logs";
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITIES } from "./activity-logs";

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
	])("%s has a label for every action and entity", (_, locale) => {
		for (const a of ACTIVITY_ACTIONS)
			expect(locale.activity_logs.actions).toHaveProperty(a);
		for (const e of ACTIVITY_ENTITIES)
			expect(locale.activity_logs.entities).toHaveProperty(e);
	});
});

// PNTC: LOG-W17
describe("activity-logs route validateSearch", () => {
	const validate = (search: Record<string, unknown>) =>
		(
			Route.options.validateSearch as (s: Record<string, unknown>) => {
				action_type?: string;
				entity_type?: string;
			}
		)(search);

	it("keeps every shared action in the URL (DOWNLOAD included)", () => {
		for (const a of activityAction.options)
			expect(validate({ action_type: a }).action_type).toBe(a);
	});

	it("keeps every shared entity in the URL", () => {
		for (const e of activityEntity.options)
			expect(validate({ entity_type: e }).entity_type).toBe(e);
	});

	it("drops unknown values", () => {
		expect(validate({ action_type: "NOPE" }).action_type).toBeUndefined();
	});

	it("filter entity list matches the shared enum", () => {
		expect([...ACTIVITY_ENTITIES].sort()).toEqual(
			[...activityEntity.options].sort(),
		);
	});
});
