import { permissions } from "@pos-kasir/shared/permissions";
import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import id from "../locales/id.json";

// Permissions without a role-form label, with the reason. Empty: every permission has one.
const NO_LABEL: Record<string, string> = {};

describe("AUTH-P54 permission labels (#639)", () => {
	for (const [name, locale] of [
		["en", en],
		["id", id],
	] as const) {
		it(`every shared permission has a roles.permissions label in ${name}`, () => {
			const labels = locale.roles.permissions as Record<string, string>;
			for (const p of permissions)
				if (!(p in NO_LABEL)) expect(labels[p], p).toBeTruthy();
			expect(
				Object.keys(labels).filter((k) => !permissions.includes(k as never)),
			).toEqual([]);
		});
	}
});
