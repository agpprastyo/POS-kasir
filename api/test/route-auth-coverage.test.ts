/// <reference types="@cloudflare/vitest-pool-workers" />
/// <reference types="vite/client" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { builtinRolePermissions, type Permission } from "@pos-kasir/shared";
import { describe, expect, it } from "vitest";
import appSrc from "../src/app.ts?raw";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
type Sub = { routes: { method: string; path: string }[] };
const ORIGIN = "http://localhost:8787";
// One request per route (~90): wall time scales with the route count and CPU contention.
// A timeout here also leaks in-flight D1 work past the test and breaks isolated-storage
// pop (".sqlite-shm/-wal" error), so the budget is explicit, not the 5s default.
const SLOW = 30_000;

// Route tables are enumerated from the real sub-apps (`.routes`) and the mount paths
// parsed from src/app.ts, so a new route cannot slip in unlisted.
const mods = import.meta.glob<Record<string, unknown>>("../src/routes/*.ts", {
	eager: true,
});
const subApps = new Map<string, Sub>();
for (const m of Object.values(mods))
	for (const [name, v] of Object.entries(m))
		if (v && typeof v === "object" && "routes" in v)
			subApps.set(name, v as Sub);

const mounts = [...appSrc.matchAll(/app\.route\("([^"]+)", (\w+)\)/g)].map(
	(m) => [m[1] as string, m[2] as string] as const,
);

const join = (a: string, b: string) =>
	(a === "/" ? "" : a) + (b === "/" ? (a === "/" ? "/" : "") : b);

const registered = new Set<string>();
for (const [prefix, name] of mounts) {
	for (const r of subApps.get(name)?.routes ?? []) {
		if (r.method === "ALL") continue; // `use(...)` middleware, not an endpoint
		registered.add(`${r.method} ${join(prefix, r.path)}`);
	}
}

// Public on purpose. Anything else must answer 401 without a session.
const PUBLIC = new Set([
	"GET /healthz",
	"GET /api/v1/assets/*", // R2 branding assets (<img> tags carry no cookie)
	"GET /assets/*", // legacy asset path
	"POST /api/v1/orders/midtrans-notification", // webhook, verified by SHA-512 signature_key
]);
// Handlers registered directly on `app` in app.ts (Better Auth, public by design).
const DIRECT_ON_APP = [
	'app.post("/api/auth/sign-in/email"',
	'app.post("/api/auth/sign-in/social"',
	'app.on(["POST", "GET"], "/api/auth/*"',
	// Own permissions of the signed-in user; `requireAuth` only (#357).
	'app.get("/api/v1/me", requireAuth',
];

// Required permission per route. "any" = every signed-in role (cashier included), so
// widening or narrowing a permission shows up as a diff here.
const REQUIRED: Record<string, Permission | readonly Permission[] | "any"> = {
	"GET /api/v1/payment-methods": "any",
	"GET /api/v1/activity-logs": "activity_log.view",
	"GET /api/v1/activity-logs/users": "activity_log.view",
	"GET /api/v1/ws": "any",

	// Session only (no workspace needed): every signed-in user lists and switches their own workspaces.
	"GET /api/v1/workspaces": "any",
	"POST /api/v1/workspaces/switch": "any",

	"GET /api/v1/users": "user.read",
	"GET /api/v1/users/:id": "user.read",
	"POST /api/v1/users": "user.create",
	"PUT /api/v1/users/:id": "user.update",
	"POST /api/v1/users/:id/toggle-status": "user.update",
	"DELETE /api/v1/users/:id": "user.delete",

	"GET /api/v1/roles/permissions": "role.manage",
	"GET /api/v1/roles": ["role.manage", "user.create", "user.update"],
	"POST /api/v1/roles": "role.manage",
	"PUT /api/v1/roles/:id": "role.manage",
	"DELETE /api/v1/roles/:id": "role.manage",

	"GET /api/v1/categories": "any",
	"GET /api/v1/categories/count": "any",
	"POST /api/v1/categories": "category.create",
	"GET /api/v1/categories/:id": "category.update",
	"PUT /api/v1/categories/:id": "category.update",
	"DELETE /api/v1/categories/:id": "category.delete",

	"GET /api/v1/cancellation-reasons": "any",
	"POST /api/v1/cancellation-reasons": "settings.manage",
	"PUT /api/v1/cancellation-reasons/:id": "settings.manage",
	"DELETE /api/v1/cancellation-reasons/:id": "settings.manage",

	"GET /api/v1/products": "any",
	"GET /api/v1/products/trash": "product.delete",
	"POST /api/v1/products": "product.create",
	"GET /api/v1/products/:id": "any",
	"PATCH /api/v1/products/:id": "product.update",
	"DELETE /api/v1/products/:id": "product.delete",
	"POST /api/v1/products/trash/:id/restore": "product.delete",
	"POST /api/v1/products/:id/image": "product.update",
	"GET /api/v1/products/:id/stock-history": "product.update",
	"POST /api/v1/products/:product_id/options": "product.update",

	// Orders: signed-in roles pass the route; refund/cancel-paid are checked inside the handler.
	"POST /api/v1/orders": "any",
	"GET /api/v1/orders": "any",
	"GET /api/v1/orders/:id": "any",
	"POST /api/v1/orders/:id/apply-promotion": "any",
	"POST /api/v1/orders/:id/pay/manual": "any",
	"POST /api/v1/orders/:id/pay/midtrans": "any",
	"POST /api/v1/orders/:id/update-status": "any",
	"POST /api/v1/orders/:id/cancel": "any",
	"GET /api/v1/orders/:id/print-data": "any",

	"GET /api/v1/promotions": "any",
	"POST /api/v1/promotions": "promotion.create",
	"PUT /api/v1/promotions/:id": "promotion.update",
	"DELETE /api/v1/promotions/:id": "promotion.delete",

	"GET /api/v1/shifts/current": "any",
	"POST /api/v1/shifts/start": "any",
	"POST /api/v1/shifts/end": "any",
	"POST /api/v1/shifts/cash-transaction": "any",

	"GET /api/v1/customers": "any",
	"POST /api/v1/customers": "customer.create",
	"GET /api/v1/customers/:id": "any",
	"PUT /api/v1/customers/:id": "customer.update",

	// Own-only for cashiers (checked inside the handler); the rest need report.view.
	"GET /api/v1/reports/cashier-performance": "any",
	"GET /api/v1/reports/cashier-performance/:userId": "any",
	"GET /api/v1/reports/dashboard-summary": "report.view",
	"GET /api/v1/reports/low-stock": "report.view",
	"GET /api/v1/reports/sales": "report.view",
	"GET /api/v1/reports/products": "report.view",
	"GET /api/v1/reports/payment-methods": "report.view",
	"GET /api/v1/reports/cancellations": "report.view",
	"GET /api/v1/reports/profit-summary": "report.view",
	"GET /api/v1/reports/profit-products": "report.view",
	"GET /api/v1/reports/promotions": "report.view",
	"GET /api/v1/reports/shift-summary": "report.view",

	"GET /api/v1/settings/branding": "any",
	"PUT /api/v1/settings/branding": "settings.manage",
	"POST /api/v1/settings/branding/logo": "settings.manage",
	"GET /api/v1/settings/printer": "any",
	"PUT /api/v1/settings/printer": "settings.manage",
	"GET /api/v1/settings/backup": "settings.manage",
	"PUT /api/v1/settings/backup": "settings.manage",
	"GET /api/v1/backups": "settings.manage",
	"POST /api/v1/backups/run": "settings.manage",
	"GET /api/v1/backups/:kind/:date/download": "settings.manage",
	"GET /api/v1/workspace-backup/export": "settings.manage",
	"POST /api/v1/workspace-backup/restore": "settings.manage",
};

const split = (key: string) => {
	const [method, path] = key.split(" ") as [string, string];
	return { method, url: `${ORIGIN}${path.replace(/:\w+/g, "x")}` };
};
const send = (key: string, cookie?: string) => {
	const { method, url } = split(key);
	return SELF.fetch(url, { method, headers: cookie ? { Cookie: cookie } : {} });
};

const protectedRoutes = [...registered].filter((k) => !PUBLIC.has(k)).sort();

describe("route auth coverage (#393)", () => {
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

	it("every non-public route is classified in REQUIRED (and vice versa)", () => {
		expect(protectedRoutes).toEqual(Object.keys(REQUIRED).sort());
	});

	// PNTC: AUTH-N35
	it(
		"non-public routes answer 401 without a session",
		async () => {
			const statuses = await Promise.all(
				protectedRoutes.map(
					async (key) => [key, (await send(key)).status] as const,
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
		"cashier gets 403 on every permission-gated route, not on 'any' routes",
		async () => {
			const db = (env as TestEnv).DB;
			await applyD1Migrations(db, (env as TestEnv).TEST_MIGRATIONS);
			const cookie = await seedAndSignIn("rac-cashier", "cashier", {
				name: "c",
			});
			expect(cookie).not.toBe("");

			const cashierPerms = builtinRolePermissions.cashier ?? [];
			const bad = (
				await Promise.all(
					Object.entries(REQUIRED).map(async ([key, need]) => {
						if (need !== "any")
							for (const p of [need].flat())
								expect(cashierPerms, `${key} needs ${p}`).not.toContain(p);
						const { status } = await send(key, cookie);
						return (
							need === "any"
								? status === 401 || status === 403
								: status !== 403
						)
							? `${key} (${need}) -> ${status}`
							: "";
					}),
				)
			).filter(Boolean);
			expect(bad).toEqual([]);
		},
		SLOW,
	);
});
