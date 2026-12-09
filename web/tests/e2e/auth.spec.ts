import { mockApi, type Role, USERS } from "./support/mock-api";
import { expect, test } from "./support/test";

async function signIn(
	page: import("@playwright/test").Page,
	email: string,
	password: string,
) {
	await page.goto("/id/login");
	await page.locator("#email").fill(email);
	await page.locator("#password").fill(password);
	await page.getByRole("button", { name: "Masuk" }).click();
}

test.describe("Better Auth login", () => {
	for (const [locale, label] of [
		["id", "Gunakan akun demo:"],
		["en", "Use demo account:"],
	] as const) {
		test(`shows a single colon in the demo account label (${locale})`, async ({
			page,
		}) => {
			await mockApi(page);
			await page.goto(`/${locale}/login`);
			await expect(page.getByText(label, { exact: true })).toBeVisible();
		});
	}

	test("redirects unauthenticated users to the login page", async ({
		page,
	}) => {
		await mockApi(page);
		await page.goto("/id/order");
		await expect(page).toHaveURL(/\/id\/login$/);
		await expect(page.getByText("Selamat Datang Kembali")).toBeVisible();
	});

	test("keeps the submit button disabled for an invalid email", async ({
		page,
	}) => {
		await mockApi(page);
		await page.goto("/id/login");
		await page.locator("#email").fill("not-an-email");
		await page.locator("#password").fill("x");
		await expect(page.getByRole("button", { name: "Masuk" })).toBeDisabled();
	});

	test("shows a server error for wrong credentials", async ({ page }) => {
		await mockApi(page);
		await signIn(page, USERS.admin.email, "wrong-password");
		await expect(
			page.locator("form").getByText("Invalid email or password"),
		).toBeVisible();
		await expect(page).toHaveURL(/\/id\/login$/);
	});

	for (const role of ["admin", "cashier"] as Role[]) {
		test(`signs in as ${role} and lands on the dashboard`, async ({ page }) => {
			await mockApi(page);
			await signIn(page, USERS[role].email, USERS[role].password);
			await expect(page).toHaveURL(/\/id$/);
			await expect(page).not.toHaveURL(/login/);

			// Reports menu is admin-only (RBAC).
			const reports = page.getByRole("link", { name: "Laporan" });
			if (role === "admin") {
				await expect(reports.first()).toBeVisible();
			} else {
				await expect(
					page.getByRole("link", { name: "Kasir" }).first(),
				).toBeVisible();
				await expect(reports).toHaveCount(0);
			}
		});
	}

	test("signs out and returns to the login page", async ({ page }) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id");
		await page
			.getByRole("button", { name: /logout|keluar/i })
			.first()
			.click();
		await expect(page).toHaveURL(/\/id\/login$/);
	});
});
