import { expect, test } from "@playwright/test";
import { DEMO_USERS } from "./support";

// Read-only post-deploy smoke against production (issue #198): 200 checks,
// login page + session endpoint. No orders, no stock or
// other data changes. A failure fails the deploy workflow run; rollback is
// manual (docs/operations.md).
//
// Deviation from the issue text ("demo admin login succeeds"): production
// runs a real Turnstile secret, and the widget never completes in headless
// automation (verified 2026-12-13; a fake token answers 403). So this spec
// asserts the login page renders the demo account, the widget gate keeps
// Masuk disabled until verification, and get-session answers 200. A full
// login is proven on staging instead, where the dummy Turnstile keys pass.
const LANDING = process.env.SMOKE_LANDING_URL ?? "https://lokakas.id";
const APP = process.env.SMOKE_BASE_URL ?? "https://app.lokakas.id";
const API = process.env.SMOKE_API_URL ?? "https://api.lokakas.id";

test.describe("production smoke (read-only)", () => {
	test("landing, app and API health answer 200", async ({ request }) => {
		for (const [name, url] of [
			["landing", `${LANDING}/`],
			["app login", `${APP}/id/login`],
		] as const) {
			const res = await request.get(url);
			expect(res.status(), name).toBe(200);
		}
		const health = await request.get(`${API}/healthz`);
		expect(health.status(), "api healthz").toBe(200);
		const body = (await health.json()) as { data?: { status?: string } };
		expect(body.data?.status).toBe("ok");
	});

	test("login page, Turnstile gate and session endpoint answer", async ({
		page,
	}) => {
		const mutations: string[] = [];
		page.on("request", (req) => {
			const url = new URL(req.url());
			if (url.pathname.startsWith("/api/v1/") && req.method() !== "GET") {
				mutations.push(`${req.method()} ${url.pathname}`);
			}
		});

		await page.goto("/id/login");
		await page.locator("#email").fill(DEMO_USERS.admin.email);
		await page.locator("#password").fill(DEMO_USERS.admin.password);
		await expect(page.getByText(DEMO_USERS.admin.email).first()).toBeVisible();
		// Real Turnstile is present and gates submit until verified (see header).
		await expect(
			page.getByRole("group", { name: /Verifikasi|Verification/ }),
		).toBeVisible();
		await expect(page.getByRole("button", { name: "Masuk" })).toBeDisabled();

		const session = await page.request.get("/api/auth/get-session");
		expect(session.status(), "get-session").toBe(200);
		expect(mutations, "read-only: no /api/v1 writes").toEqual([]);
	});
});
