import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROUTE_PERMISSIONS } from "./permissions";
import { hasApiAccess } from "./rbac";
import { RBAC_RULES } from "./rbacRules";

// Expected values are written out by hand from `api/src/routes/*` (`requireRole`), not derived from the code under test.
describe("hasApiAccess mirrors Worker guards", () => {
	const cases: [
		string,
		"GET" | "POST" | "PUT" | "PATCH" | "DELETE",
		string,
		boolean,
	][] = [
		["cashier", "GET", "/reports/sales", false],
		["cashier", "GET", "/reports/dashboard-summary", false],
		["cashier", "GET", "/reports/cashier-performance", true],
		["manager", "GET", "/reports/cashier-performance", true],
		["cashier", "GET", "/reports/cashier-performance/{userId}", true],
		["manager", "GET", "/reports/cashier-performance/{userId}", true],
		["cashier", "GET", "/users", false],
		["cashier", "POST", "/customers", false],
		["cashier", "GET", "/products", true],
		["cashier", "GET", "/customers", true],
		["cashier", "POST", "/orders", true],
		["cashier", "GET", "/settings/branding", true],
		["manager", "GET", "/reports/sales", true],
		["manager", "GET", "/users", true],
		["manager", "POST", "/customers", true],
		["manager", "GET", "/activity-logs", false],
		["manager", "GET", "/activity-logs/users", false],
		["admin", "GET", "/activity-logs/users", true],
		["manager", "DELETE", "/products/{id}", false],
		["admin", "GET", "/activity-logs", true],
		["admin", "DELETE", "/products/{id}", true],
		["guest", "GET", "/users", false],
		[undefined as unknown as string, "GET", "/products", false],
		["cashier", "PUT", "/promotions/{id}", false],
		["cashier", "DELETE", "/promotions/{id}", false],
		["cashier", "GET", "/promotions", true],
		["manager", "PUT", "/promotions/{id}", true],
		["admin", "PUT", "/promotions/{id}", true],
		["admin", "GET", "/not-in-rules", false],
		["super_admin", "GET", "/activity-logs", true],
		["super_admin", "DELETE", "/products/{id}", true],
		["super_admin", "GET", "/not-in-rules", false],
	];
	for (const [role, method, path, allowed] of cases) {
		it(`${role} ${method} ${path} -> ${allowed}`, () => {
			expect(hasApiAccess(role ? { role } : null, method, path)).toBe(allowed);
		});
	}

	it("custom role: only its own permissions open endpoints", () => {
		const u = {
			role: "stok",
			permissions: ["product.read", "product.create", "product.update"],
		};
		expect(hasApiAccess(u, "POST", "/products")).toBe(true);
		expect(hasApiAccess(u, "DELETE", "/products/{id}")).toBe(false);
		expect(hasApiAccess(u, "GET", "/reports/sales")).toBe(false);
		expect(hasApiAccess(u, "GET", "/products")).toBe(true);
		expect(
			hasApiAccess({ role: "kosong", permissions: [] }, "POST", "/products"),
		).toBe(false);
		expect(hasApiAccess({ role: "kosong" }, "POST", "/products")).toBe(false);
	});

	it("every /reports/* rule needs report.view, except the self-scoped cashier-performance", () => {
		const reports = Object.entries(RBAC_RULES).filter(
			([k]) =>
				k.startsWith("GET /reports/") &&
				k !== "GET /reports/cashier-performance" &&
				k !== "GET /reports/cashier-performance/{userId}",
		);
		expect(reports.length).toBeGreaterThan(0);
		for (const [, need] of reports) {
			expect(need).toBe("report.view");
		}
	});
});

describe("route coverage", () => {
	it("every dashboard route file has an entry in ROUTE_PERMISSIONS", () => {
		const dir = join(__dirname, "../../routes/$locale");
		const files = readdirSync(dir).filter(
			(f) => f.startsWith("_dashboard.") && f !== "_dashboard.tsx",
		);
		for (const f of files) {
			// `product_.$id` (detail) is guarded with its list route's key
			const name = f
				.replace("_dashboard.", "")
				.replace(".tsx", "")
				.replace(/_\..*$/, "");
			if (name === "forbidden") continue;
			// cashier detail has its own key + self check (cashier sees only themselves)
			const isCashierDetail = f === "_dashboard.reports_.$userId.tsx";
			const key = isCashierDetail
				? "/$locale/reports/$userId"
				: name === "index"
					? "/$locale"
					: `/$locale/${name}`;
			expect(
				ROUTE_PERMISSIONS[key],
				`${f} missing in ROUTE_PERMISSIONS`,
			).toBeDefined();
			const src = readFileSync(join(dir, f), "utf8");
			if (isCashierDetail) {
				expect(src, `${f} missing self guard`).toContain(
					`canAccessRoute(user, "${key}")`,
				);
			} else {
				expect(src, `${f} missing guardRoute`).toContain(
					`guardRoute("${key}")`,
				);
			}
		}
	});
});

// Expected keys written by hand from `requirePermission(...)` in `api/src/routes/*` (the API test
// `route-auth-coverage.test.ts` pins those); the UI must be neither stricter nor looser.
describe("rbacRules mirror the API gates", () => {
	const POS_SETTINGS = ["pos.use", "settings.manage"];
	const cases: [string, "GET" | "POST" | "PUT", string, string[]][] = [
		[
			"branding",
			"GET",
			"/settings/branding",
			["pos.use", "data.read", "settings.manage"],
		],
		["printer", "GET", "/settings/printer", POS_SETTINGS],
		["payment methods", "GET", "/payment-methods", POS_SETTINGS],
		["cancellation reasons", "GET", "/cancellation-reasons", POS_SETTINGS],
		["categories", "GET", "/categories", ["data.read", "category.read"]],
		["products", "GET", "/products/{id}", ["data.read", "product.read"]],
		["customers", "GET", "/customers", ["data.read", "customer.read"]],
		["promotions", "GET", "/promotions", ["data.read", "promotion.read"]],
		[
			"cashier performance",
			"GET",
			"/reports/cashier-performance",
			["pos.use", "report.view"],
		],
		["checkout", "POST", "/orders", ["pos.use"]],
		["history", "GET", "/orders", ["pos.use"]],
		["items", "PUT", "/orders/{id}/items", ["pos.use"]],
		["shift", "GET", "/shifts/current", ["pos.use"]],
	];
	for (const [name, method, path, keys] of cases) {
		it(`${name}: ${method} ${path} needs any of ${keys.join(", ")}`, () => {
			expect(RBAC_RULES[`${method} ${path}`]).toEqual(
				keys.length === 1 ? keys[0] : keys,
			);
		});
	}

	// PNTC: AUTH-P61
	it("AUTH-P61 a role holding a rule's key calls it; super admin calls every rule", () => {
		for (const [key, need] of Object.entries(RBAC_RULES)) {
			const [method, path] = key.split(" ") as ["GET", string];
			if (typeof need === "object" && "all" in need) {
				expect(
					hasApiAccess({ role: "x", permissions: [...need.all] }, method, path),
					`${key} with all`,
				).toBe(true);
				for (const p of need.all)
					expect(
						hasApiAccess({ role: "x", permissions: [p] }, method, path),
						`${key} with only ${p}`,
					).toBe(false);
			} else {
				for (const p of typeof need === "string" ? [need] : need)
					expect(
						hasApiAccess({ role: "x", permissions: [p] }, method, path),
						`${key} with ${p}`,
					).toBe(true);
			}
			expect(hasApiAccess({ role: "super_admin" }, method, path), key).toBe(
				true,
			);
		}
	});

	it("POST /orders/{id}/refund requires both pos.use and order.refund", () => {
		expect(
			hasApiAccess(
				{ role: "x", permissions: ["order.refund"] },
				"POST",
				"/orders/{id}/refund",
			),
		).toBe(false);
		expect(
			hasApiAccess(
				{ role: "x", permissions: ["pos.use"] },
				"POST",
				"/orders/{id}/refund",
			),
		).toBe(false);
		expect(
			hasApiAccess(
				{ role: "x", permissions: ["pos.use", "order.refund"] },
				"POST",
				"/orders/{id}/refund",
			),
		).toBe(true);
	});

	// PNTC: AUTH-N99
	it("AUTH-N99 no rule is open to every user; empty role calls nothing, read-only role calls no write and no checkout", () => {
		expect(Object.values(RBAC_RULES)).not.toContain("any");
		const readOnly = {
			role: "ro",
			permissions: ["data.read", "product.read", "customer.read"],
		};
		for (const key of Object.keys(RBAC_RULES)) {
			const [method, path] = key.split(" ") as ["GET", string];
			expect(
				hasApiAccess({ role: "empty", permissions: [] }, method, path),
				key,
			).toBe(false);
			if (method !== "GET" || /^\/(orders|shifts)/.test(path))
				expect(hasApiAccess(readOnly, method, path), key).toBe(false);
		}
		expect(hasApiAccess(readOnly, "GET", "/products")).toBe(true);
		expect(hasApiAccess(readOnly, "GET", "/payment-methods")).toBe(false);
	});
});
