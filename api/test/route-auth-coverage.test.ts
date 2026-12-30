/// <reference types="@cloudflare/vitest-pool-workers" />
/// <reference types="vite/client" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions } from "@lokakas/shared";
import { describe, expect, it } from "vitest";
import { appSrc, mounts, routes, satisfies, subApps } from "./helpers/routes";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const ORIGIN = "http://localhost:8787";
// One request per route (~80): wall time scales with the route count and CPU contention.
// A timeout here also leaks in-flight D1 work past the test and breaks isolated-storage
// pop (".sqlite-shm/-wal" error), so the budget is explicit, not the 5s default.
const SLOW = 30_000;

const registered = new Set(routes.map((r) => r.key));

// Routes that declare no `requirePermission(...)`, each with its reason (#637 item 1). A new route
// without a gate and without an entry here fails CI; an entry that gains a gate must be removed.
const ALLOWLIST: Record<string, string> = {
	"GET /healthz": "public liveness probe",
	"GET /api/v1/assets/*":
		"public R2 branding assets (<img> tags carry no cookie)",
	"GET /assets/*": "public legacy asset path",
	"POST /api/v1/orders/midtrans-notification":
		"webhook, verified by SHA-512 signature_key",
	"GET /api/v1/workspaces":
		"session only (requireSession): every user lists their own workspaces before one is active",
	"POST /api/v1/workspaces/switch":
		"session only (requireSession): every user switches among their own workspaces",
	"GET /api/v1/workspaces/:workspaceId/invitations":
		"session only (requireSession) + requireWorkspaceOwner check in handler",
	"POST /api/v1/workspaces/:workspaceId/invitations":
		"session only (requireSession) + requireWorkspaceOwner check in handler",
	"DELETE /api/v1/workspaces/:workspaceId/invitations/:id":
		"session only (requireSession) + requireWorkspaceOwner check in handler",
	"POST /api/v1/workspaces/invitations/accept":
		"session only (requireSession): authenticated user accepts a valid invitation token",
	"DELETE /api/v1/workspaces/:workspaceId/members/:targetUserId":
		"session only (requireSession) + requireWorkspaceOwner check in handler",
};
// Public on purpose: must answer without a session. Everything else not allowlisted answers 401.
const PUBLIC = new Set([
	"GET /healthz",
	"GET /api/v1/assets/*",
	"GET /assets/*",
	"POST /api/v1/orders/midtrans-notification",
]);
// Handlers registered directly on `app` in app.ts (Better Auth, public by design).
const DIRECT_ON_APP = [
	'app.post("/api/auth/sign-in/email"',
	'app.post("/api/auth/request-password-reset"',
	'app.post("/api/auth/reset-password"',
	'app.post("/api/auth/sign-in/social"',
	'app.on(["POST", "GET"], "/api/auth/*"',
	// Own permissions of the signed-in user; `requireAuth` only (#357).
	'app.get("/api/v1/me", requireAuth',
];

// Policy: the exact permission each gated route demands. `a|b` = any one of them, `&` = all clauses.
// Compared with the keys read from the real `requirePermission(...)` calls, so a wrong key in a route
// (or a stale line here) goes red.
const EXPECTED: Record<string, string> = {
	"GET /api/v1/payment-methods": "pos.use|settings.manage",
	"POST /api/v1/payment-methods": "settings.manage",
	"PUT /api/v1/payment-methods/:id": "settings.manage",
	"GET /api/v1/activity-logs": "activity_log.view",
	"GET /api/v1/activity-logs/export": "activity_log.export",
	"GET /api/v1/activity-logs/users": "activity_log.view",

	"GET /api/v1/users": "user.read",
	"GET /api/v1/users/:id": "user.read",
	"POST /api/v1/users": "user.create",
	"PUT /api/v1/users/:id": "user.update",
	"POST /api/v1/users/:id/toggle-status": "user.update",
	"DELETE /api/v1/users/:id": "user.delete",
	"DELETE /api/v1/users/:id/mfa": "user.update",
	"GET /api/v1/users/:id/sessions": "user.read",
	"DELETE /api/v1/users/:id/sessions/:sessionId": "user.update",
	"GET /api/v1/receivables": "customer.read",
	"GET /api/v1/receivables/aging": "customer.read",
	"POST /api/v1/receivables": "pos.use",
	"POST /api/v1/receivables/:id/payments": "pos.use",

	"GET /api/v1/roles/permissions": "role.manage",
	"GET /api/v1/roles": "role.manage|user.create|user.update",
	"POST /api/v1/roles": "role.manage",
	"PUT /api/v1/roles/:id": "role.manage",
	"DELETE /api/v1/roles/:id": "role.manage",

	"GET /api/v1/categories": "data.read|category.read",
	"GET /api/v1/categories/count": "data.read|category.read",
	"POST /api/v1/categories": "category.create",
	"GET /api/v1/categories/:id": "category.update",
	"PUT /api/v1/categories/:id": "category.update",
	"DELETE /api/v1/categories/:id": "category.delete",

	// The cancel dialog (checkout) reads active reasons; settings.manage also sees inactive ones (?all=1).
	"GET /api/v1/cancellation-reasons": "pos.use|settings.manage",
	"POST /api/v1/cancellation-reasons": "settings.manage",
	"PUT /api/v1/cancellation-reasons/:id": "settings.manage",
	"DELETE /api/v1/cancellation-reasons/:id": "settings.manage",

	"GET /api/v1/products": "data.read|product.read",
	"GET /api/v1/products/trash": "product.delete",
	"GET /api/v1/products/export": "data.read|product.read",
	"POST /api/v1/products/import": "product.create",
	"POST /api/v1/products": "product.create",
	"GET /api/v1/products/:id": "data.read|product.read",
	"PATCH /api/v1/orders/:id/items/:itemId/kitchen-status": "pos.use",
	"PATCH /api/v1/products/:id": "product.update",
	"DELETE /api/v1/products/:id": "product.delete",
	"POST /api/v1/products/trash/:id/restore": "product.delete",
	"POST /api/v1/products/:id/image": "product.update",
	"GET /api/v1/products/:id/stock-history": "product.update",
	"POST /api/v1/products/:id/adjust-stock": "product.update",
	"POST /api/v1/products/:product_id/options": "product.update",

	// Orders, shifts, history: `pos.use`. Refund and cancel-paid add order.refund / order.cancel inside the handler.
	"POST /api/v1/orders": "pos.use",
	"GET /api/v1/orders": "pos.use",
	"GET /api/v1/orders/:id": "pos.use",
	"POST /api/v1/orders/:id/refund": "pos.use&order.refund",
	"POST /api/v1/orders/:id/apply-promotion": "pos.use",
	"POST /api/v1/orders/:id/pay/manual": "pos.use",
	"POST /api/v1/orders/:id/pay/midtrans": "pos.use",
	"POST /api/v1/orders/:id/update-status": "pos.use",
	"POST /api/v1/orders/:id/cancel": "pos.use",
	"GET /api/v1/orders/:id/print-data": "pos.use",

	"GET /api/v1/promotions": "data.read|promotion.read",
	"POST /api/v1/promotions": "promotion.create",
	"PUT /api/v1/promotions/:id": "promotion.update",
	"DELETE /api/v1/promotions/:id": "promotion.delete",
	"GET /api/v1/vouchers": "promotion.read",
	"POST /api/v1/vouchers": "promotion.create",
	"POST /api/v1/vouchers/validate": "pos.use",
	"GET /api/v1/customer-groups": "customer.read",
	"POST /api/v1/customer-groups": "customer.create",
	"DELETE /api/v1/customer-groups/:id": "customer.delete",
	"GET /api/v1/ingredients": "product.read",
	"POST /api/v1/ingredients": "product.create",
	"DELETE /api/v1/ingredients/:id": "product.delete",
	"GET /api/v1/suppliers": "product.read",
	"POST /api/v1/suppliers": "product.create",
	"DELETE /api/v1/suppliers/:id": "product.delete",

	"GET /api/v1/shifts/current": "pos.use",
	"POST /api/v1/shifts/start": "pos.use",
	"POST /api/v1/shifts/end": "pos.use",
	"POST /api/v1/shifts/cash-transaction": "pos.use",

	"GET /api/v1/customers": "data.read|customer.read",
	"POST /api/v1/customers": "customer.create",
	"GET /api/v1/customers/:id": "data.read|customer.read",
	"PUT /api/v1/customers/:id": "customer.update",
	"DELETE /api/v1/customers/:id": "customer.delete",

	// Own row only without report.view (checked inside the handler); the rest need report.view.
	"GET /api/v1/reports/cashier-performance": "pos.use|report.view",
	"GET /api/v1/reports/cashier-performance/:userId": "pos.use|report.view",
	"GET /api/v1/reports/dashboard-summary": "report.view",
	"GET /api/v1/reports/low-stock": "report.view",
	"GET /api/v1/reports/sales": "report.view",
	"GET /api/v1/reports/products": "report.view",
	"GET /api/v1/reports/payment-methods": "report.view",
	"GET /api/v1/reports/cancellations": "report.view",
	"GET /api/v1/reports/profit-summary": "report.view",
	"GET /api/v1/reports/profit-products": "report.view",
	"GET /api/v1/expenses": "report.view",
	"POST /api/v1/expenses": "settings.manage",
	"DELETE /api/v1/expenses/:id": "settings.manage",
	"GET /api/v1/reports/promotions": "report.view",
	"GET /api/v1/reports/shift-summary": "report.view",
	"GET /api/v1/reports/employees": "report.view",
	"GET /api/v1/reports/stock-forecast": "report.view",
	"GET /api/v1/reports/margin-analysis": "report.view",
	"GET /api/v1/reports/export": "report.view",
	"GET /api/v1/reports/tax-summary": "report.view",

	// Shell data every working screen loads: logo and name (checkout, catalogue) and the printer profile.
	"GET /api/v1/settings/branding": "pos.use|data.read|settings.manage",
	"PUT /api/v1/settings/branding": "settings.manage",
	"POST /api/v1/settings/branding/logo": "settings.manage",
	"GET /api/v1/settings/printer": "pos.use|settings.manage",
	"PUT /api/v1/settings/printer": "settings.manage",
	"GET /api/v1/settings/backup": "settings.manage",
	"PUT /api/v1/settings/backup": "settings.manage",
	"GET /api/v1/settings/general": "settings.manage",
	"PUT /api/v1/settings/general": "settings.manage",
	"GET /api/v1/settings/midtrans": "settings.manage",
	"PUT /api/v1/settings/midtrans": "settings.manage",
	"GET /api/v1/settings/smtp": "settings.manage",
	"PUT /api/v1/settings/smtp": "settings.manage",
	"POST /api/v1/settings/smtp/check-dns": "settings.manage",
	"POST /api/v1/settings/smtp/test": "settings.manage",
	"GET /api/v1/settings/notifications": "settings.manage",
	"PUT /api/v1/settings/notifications": "settings.manage",
	"POST /api/v1/settings/notifications/test": "settings.manage",
	"GET /api/v1/settings/tax": "pos.use|data.read|settings.manage",
	"PUT /api/v1/settings/tax": "settings.manage",
	"GET /api/v1/backups": "settings.manage",
	"POST /api/v1/backups/run": "settings.manage",
	"GET /api/v1/backups/:kind/:date/download": "settings.manage",
	"GET /api/v1/workspace-backup/export": "settings.manage",
	"POST /api/v1/workspace-backup/restore": "settings.manage",
};

const signature = (clauses: readonly (readonly string[])[]) =>
	clauses.map((c) => c.join("|")).join("&");
const gated = routes.filter((r) => r.clauses.length > 0);
const protectedRoutes = routes.filter((r) => !PUBLIC.has(r.key));

const send = (key: string, cookie?: string) => {
	const [method, path] = key.split(" ") as [string, string];
	return SELF.fetch(`${ORIGIN}${path.replace(/:\w+/g, "x")}`, {
		method,
		headers: cookie ? { Cookie: cookie } : {},
	});
};

describe("route auth coverage (#393, #640)", () => {
	it("enumerates every router mounted in app.ts and no stray app handlers", () => {
		expect(mounts.length).toBeGreaterThan(0);
		for (const [, name] of mounts) expect(subApps.has(name), name).toBe(true);
		const direct =
			appSrc.match(/^\s*app\.(get|post|put|patch|delete|all|on)\(.*$/gm) ?? [];
		for (const line of direct)
			expect(
				DIRECT_ON_APP.some((p) => line.trim().startsWith(p)),
				`new handler registered directly on app: ${line}`,
			).toBe(true);
		for (const p of PUBLIC)
			expect(registered.has(p), `stale public entry ${p}`).toBe(true);
	});

	// PNTC: AUTH-P55
	it("AUTH-P55 every route declares a permission or is allowlisted with a reason", () => {
		const open = routes.filter((r) => r.clauses.length === 0).map((r) => r.key);
		expect(
			open.filter((k) => !(k in ALLOWLIST)),
			"route without requirePermission and not in ALLOWLIST",
		).toEqual([]);
		for (const k of Object.keys(ALLOWLIST)) {
			expect(registered.has(k), `stale allowlist entry ${k}`).toBe(true);
			expect(open, `${k} is gated now: drop it from ALLOWLIST`).toContain(k);
			expect(ALLOWLIST[k]?.length, `${k} needs a reason`).toBeGreaterThan(10);
		}
	});

	// PNTC: AUTH-P55
	it("AUTH-P55 the keys read from requirePermission(...) equal the policy table, route by route", () => {
		expect(gated.map((r) => r.key).sort()).toEqual(
			Object.keys(EXPECTED).sort(),
		);
		for (const r of gated)
			expect(signature(r.clauses), r.key).toBe(EXPECTED[r.key]);
	});

	// PNTC: AUTH-N35
	it(
		"AUTH-N35 non-public routes answer 401 without a session",
		async () => {
			const statuses = await Promise.all(
				protectedRoutes.map(
					async (r) => [r.key, (await send(r.key)).status] as const,
				),
			);
			const bad = statuses
				.filter(([, status]) => status !== 401)
				.map(([key, status]) => `${key} -> ${status}`);
			expect(bad, "routes reachable without a session").toEqual([]);
		},
		SLOW,
	);

	// PNTC: AUTH-N36
	it(
		"AUTH-N36 cashier preset gets 403 exactly on the routes whose keys it lacks",
		async () => {
			await applyD1Migrations(
				(env as TestEnv).DB,
				(env as TestEnv).TEST_MIGRATIONS,
			);
			const cookie = await seedAndSignIn("rac-cashier", "cashier", {
				name: "c",
			});
			expect(cookie).not.toBe("");
			const perms = builtinRolePermissions.cashier ?? [];
			const bad: string[] = [];
			for (const r of gated) {
				const { status } = await send(r.key, cookie);
				const allowed = satisfies(perms, r.clauses);
				if (allowed ? status === 403 : status !== 403) {
					bad.push(r.key);
				}
			}
			expect(bad).toEqual([]);
		},
		SLOW,
	);
});
