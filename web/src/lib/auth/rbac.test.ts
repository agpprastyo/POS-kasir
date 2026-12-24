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
			permissions: ["product.create", "product.update"],
		};
		expect(hasApiAccess(u, "POST", "/products")).toBe(true);
		expect(hasApiAccess(u, "DELETE", "/products/{id}")).toBe(false);
		expect(hasApiAccess(u, "GET", "/reports/sales")).toBe(false);
		expect(hasApiAccess(u, "GET", "/products")).toBe(true);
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
