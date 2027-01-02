import {
	type APIRequestContext,
	type APIResponse,
	expect,
	type Page,
} from "@playwright/test";

export type Role = "admin" | "manager" | "cashier";

// Real demo accounts seeded on staging/production (Linear PNTC docs runs). Passwords
// can be overridden with E2E_<ROLE>_PASSWORD secrets if they are rotated.
export const DEMO_USERS: Record<Role, { email: string; password: string }> = {
	admin: {
		email: "admin@example.com",
		password: process.env.E2E_ADMIN_PASSWORD || "passwordrahasia",
	},
	manager: {
		email: "manager@example.com",
		password: process.env.E2E_MANAGER_PASSWORD || "passwordrahasia",
	},
	cashier: {
		email: "cashier@example.com",
		password: process.env.E2E_CASHIER_PASSWORD || "passwordrahasia",
	},
};

export async function loginViaUi(page: Page, role: Role) {
	const user = DEMO_USERS[role];
	await page.goto("/id/login");
	await page.locator("#email").fill(user.email);
	await page.locator("#password").fill(user.password);
	const submit = page.getByRole("button", { name: "Masuk" });
	await expect(submit).toBeEnabled({ timeout: 30_000 });
	await submit.click();
	await expect(page, `login as ${role}`).toHaveURL(/\/id$/, {
		timeout: 30_000,
	});
}

/** Sign in through the API (cookie kept in the browser context). Better Auth
 * rejects POSTs without an allowed Origin, hence the explicit header. Staging
 * has TURNSTILE_SECRET set to the Cloudflare always-pass test secret, so the
 * dummy token passes loginGuard (docs/security.md); no token still gets 403. */
export async function apiLogin(
	request: APIRequestContext,
	role: Role,
	origin: string,
) {
	const user = DEMO_USERS[role];
	const res = await request.post("/api/auth/sign-in/email", {
		headers: {
			Origin: origin,
			"cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX",
		},
		data: { email: user.email, password: user.password },
	});
	expect(res.ok(), `API login as ${role} (HTTP ${res.status()})`).toBeTruthy();
}

type Envelope<T> = { data: T };

export async function apiJson<T>(res: APIResponse): Promise<T> {
	expect(res.ok(), `expected HTTP 200, got ${res.status()}`).toBeTruthy();
	const body = (await res.json()) as Envelope<T>;
	return body.data;
}
