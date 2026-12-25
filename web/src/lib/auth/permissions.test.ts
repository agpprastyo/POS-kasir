import { permissions } from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";
import { hasPermission } from "./access";
import { canAccessRoute, ROUTE_PERMISSIONS } from "./permissions";

const ADMIN_ONLY = ["/$locale/activity-logs"];
const MANAGER_UP = ["/$locale/users", "/$locale/reports"];
// read-only views: the cashier preset holds data.read (product, promotion and category lists)
const READ_LISTS = [
	"/$locale/product",
	"/$locale/promotions",
	"/$locale/settings",
];
const ALL = [
	"/$locale",
	"/$locale/order",
	"/$locale/transactions",
	"/$locale/customers",
	"/$locale/account",
	"/$locale/reports/$userId",
];

describe("canAccessRoute (built-in presets)", () => {
	it("admin reaches everything except role management", () => {
		for (const r of Object.keys(ROUTE_PERMISSIONS)) {
			expect(canAccessRoute({ role: "admin" }, r)).toBe(r !== "/$locale/roles");
		}
	});

	it("manager reaches everything except admin-only routes", () => {
		for (const r of [...ALL, ...READ_LISTS, ...MANAGER_UP]) {
			expect(canAccessRoute({ role: "manager" }, r)).toBe(true);
		}
		for (const r of ADMIN_ONLY) {
			expect(canAccessRoute({ role: "manager" }, r)).toBe(false);
		}
	});

	it("cashier reaches the shared routes and the read-only lists", () => {
		for (const r of [...ALL, ...READ_LISTS]) {
			expect(canAccessRoute({ role: "cashier" }, r)).toBe(true);
		}
		for (const r of [...MANAGER_UP, ...ADMIN_ONLY, "/$locale/roles"]) {
			expect(canAccessRoute({ role: "cashier" }, r)).toBe(false);
		}
	});

	it("super_admin reaches every known route and nothing unknown", () => {
		for (const r of Object.keys(ROUTE_PERMISSIONS)) {
			expect(canAccessRoute({ role: "super_admin" }, r)).toBe(true);
		}
		expect(canAccessRoute({ role: "super_admin" }, "/$locale/nope")).toBe(
			false,
		);
	});

	it("denies missing user, unknown role and unknown route", () => {
		expect(canAccessRoute(undefined, "/$locale")).toBe(false);
		expect(canAccessRoute(null, "/$locale")).toBe(false);
		expect(canAccessRoute({ role: "guest" }, "/$locale/order")).toBe(false);
		expect(canAccessRoute({ role: "guest" }, "/$locale/account")).toBe(true);
		expect(canAccessRoute({ role: "guest" }, "/$locale/users")).toBe(false);
		expect(canAccessRoute({ role: "admin" }, "/$locale/nope")).toBe(false);
	});
});

describe("canAccessRoute (custom role)", () => {
	const gated = (p: string[]) => ({ role: "kustom", permissions: p });

	it("opens only the routes its permissions allow", () => {
		const u = gated(["report.view"]);
		expect(canAccessRoute(u, "/$locale/reports")).toBe(true);
		expect(canAccessRoute(u, "/$locale/product")).toBe(false);
		expect(canAccessRoute(u, "/$locale/users")).toBe(false);
		expect(canAccessRoute(u, "/$locale/order")).toBe(false);
	});

	// PNTC: AUTH-N99
	it("AUTH-N99 an empty role keeps only the dashboard shell and the account page", () => {
		const u = gated([]);
		for (const r of ["/$locale", "/$locale/account"])
			expect(canAccessRoute(u, r)).toBe(true);
		for (const r of ALL.filter(
			(r) => !["/$locale", "/$locale/account"].includes(r),
		))
			expect(canAccessRoute(u, r)).toBe(false);
		for (const r of [...MANAGER_UP, ...ADMIN_ONLY, "/$locale/roles"]) {
			expect(canAccessRoute(u, r)).toBe(false);
		}
	});

	// PNTC: AUTH-N99
	it("AUTH-N99 without pos.use no checkout, history or cashier detail; read-only role still reads data", () => {
		const ro = gated(["data.read"]);
		for (const r of [
			"/$locale/order",
			"/$locale/transactions",
			"/$locale/reports/$userId",
		])
			expect(canAccessRoute(ro, r)).toBe(false);
		expect(canAccessRoute(ro, "/$locale/customers")).toBe(true);
		expect(canAccessRoute(gated(["pos.use"]), "/$locale/order")).toBe(true);
		expect(canAccessRoute(gated(["pos.use"]), "/$locale/customers")).toBe(
			false,
		);
	});

	// PNTC: AUTH-P63
	it("AUTH-P63 data.read or a resource read key opens the product, promotion and category (settings) lists", () => {
		for (const [route, own] of [
			["/$locale/product", "product.read"],
			["/$locale/promotions", "promotion.read"],
			["/$locale/settings", "category.read"],
		] as const) {
			expect(canAccessRoute(gated(["data.read"]), route)).toBe(true);
			expect(canAccessRoute(gated([own]), route)).toBe(true);
			expect(canAccessRoute(gated(["pos.use", "report.view"]), route)).toBe(
				false,
			);
			expect(canAccessRoute(gated([]), route)).toBe(false);
		}
		expect(canAccessRoute(gated(["customer.read"]), "/$locale/product")).toBe(
			false,
		);
	});

	it("role.manage opens role management only", () => {
		const u = gated(["role.manage"]);
		expect(canAccessRoute(u, "/$locale/roles")).toBe(true);
		expect(canAccessRoute(u, "/$locale/users")).toBe(false);
	});
});

describe("hasPermission", () => {
	it("super_admin holds every permission, a custom role only its own", () => {
		for (const p of permissions) {
			expect(hasPermission({ role: "super_admin" }, p)).toBe(true);
			expect(hasPermission({ role: "kustom", permissions: [] }, p)).toBe(false);
		}
		expect(
			hasPermission({ role: "kustom", permissions: ["order.refund"] }, [
				"order.cancel",
				"order.refund",
			]),
		).toBe(true);
	});

	it("any needs a signed-in user", () => {
		expect(hasPermission(null, "any")).toBe(false);
		expect(hasPermission({ role: "kustom" }, "any")).toBe(true);
	});
});
