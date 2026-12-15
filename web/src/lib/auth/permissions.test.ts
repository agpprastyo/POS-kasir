import { describe, expect, it } from "vitest";
import { canAccessRoute, ROUTE_ROLES } from "./permissions";

const ADMIN_ONLY = ["/$locale/activity-logs"];
const MANAGER_UP = [
	"/$locale/product",
	"/$locale/promotions",
	"/$locale/settings",
	"/$locale/users",
	"/$locale/reports",
];
const ALL = [
	"/$locale",
	"/$locale/order",
	"/$locale/transactions",
	"/$locale/customers",
	"/$locale/account",
];

describe("canAccessRoute", () => {
	it("admin reaches every route", () => {
		for (const r of Object.keys(ROUTE_ROLES)) {
			expect(canAccessRoute("admin", r)).toBe(true);
		}
	});

	it("manager reaches everything except admin-only routes", () => {
		for (const r of [...ALL, ...MANAGER_UP]) {
			expect(canAccessRoute("manager", r)).toBe(true);
		}
		for (const r of ADMIN_ONLY)
			expect(canAccessRoute("manager", r)).toBe(false);
	});

	it("cashier reaches only shared routes", () => {
		for (const r of ALL) expect(canAccessRoute("cashier", r)).toBe(true);
		for (const r of [...MANAGER_UP, ...ADMIN_ONLY]) {
			expect(canAccessRoute("cashier", r)).toBe(false);
		}
	});

	it("super_admin reaches every known route (stage-1 web, #356)", () => {
		for (const r of Object.keys(ROUTE_ROLES)) {
			expect(canAccessRoute("super_admin", r)).toBe(true);
		}
		expect(canAccessRoute("super_admin", "/$locale/nope")).toBe(false);
	});

	it("denies missing, unknown role and unknown route", () => {
		expect(canAccessRoute(undefined, "/$locale")).toBe(false);
		expect(canAccessRoute(null, "/$locale")).toBe(false);
		expect(canAccessRoute("guest", "/$locale")).toBe(false);
		expect(canAccessRoute("admin", "/$locale/nope")).toBe(false);
		expect(canAccessRoute("guest", "/$locale/order")).toBe(false);
	});
});
