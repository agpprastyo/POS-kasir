import { expect, test } from "@playwright/test";
import { mockApi } from "./support/mock-api";

// 120 rows, newest first: row 1 = newest. Every 10th is a SHIFT row, every 7th a LOGIN_FAILED row.
const rows = Array.from({ length: 120 }, (_, i) => {
	const n = i + 1;
	const shift = n % 10 === 0;
	const failed = n % 7 === 0;
	return {
		id: `l${n}`,
		userId: failed ? null : "u1",
		userName: failed ? null : "Admin",
		actionType: failed ? "LOGIN_FAILED" : "CREATE",
		entityType: shift ? "SHIFT" : failed ? "USER" : "PRODUCT",
		entityId: `ent-${String(n).padStart(3, "0")}`,
		details: "{}",
		createdAt: `2026-12-07 ${String(Math.floor((120 - n) / 60)).padStart(2, "0")}:${String((120 - n) % 60).padStart(2, "0")}:00`,
	};
});

const shiftCount = rows.filter((r) => r.entityType === "SHIFT").length;
const failedCount = rows.filter((r) => r.actionType === "LOGIN_FAILED").length;

const bodyRows = (page: import("@playwright/test").Page) =>
	page.locator("tbody tr");
const pickFilter = async (
	page: import("@playwright/test").Page,
	current: "Semua Aksi" | "Semua Entitas",
	option: string,
) => {
	await page.getByRole("combobox").filter({ hasText: current }).click();
	await page.getByRole("option", { name: option, exact: true }).click();
};

test.describe("Activity logs paging and filters", () => {
	test("page 2 at limit 20 shows rows 21-40 and total pages come from the server", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		const urls: string[] = [];
		page.on("request", (r) => urls.push(r.url()));
		await page.goto("/id/activity-logs?page=2&limit=20");
		await expect(bodyRows(page)).toHaveCount(20);
		await expect(bodyRows(page).first()).toContainText("ent-021");
		await expect(bodyRows(page).last()).toContainText("ent-040");
		await expect(page.getByText("Halaman 2 dari 6")).toBeVisible();
		expect(urls.some((u) => u.includes("/activity-logs?page=2&limit=20"))).toBe(
			true,
		);
	});

	test("pager next walks to the last page past 100 rows", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.goto("/id/activity-logs?page=5&limit=20");
		await expect(bodyRows(page).first()).toContainText("ent-081");
		await page.getByRole("button", { name: /Selanjutnya/ }).click();
		await expect(page).toHaveURL(/page=6/);
		await expect(bodyRows(page)).toHaveCount(20);
		await expect(bodyRows(page).last()).toContainText("ent-120");
		await expect(
			page.getByRole("button", { name: /Selanjutnya/ }),
		).toBeDisabled();
	});

	test("filter by entity SHIFT", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		await pickFilter(page, "Semua Entitas", "Shift");
		await expect(page).toHaveURL(/entity_type=SHIFT/);
		await expect(bodyRows(page)).toHaveCount(shiftCount);
		await expect(bodyRows(page).first()).toContainText("SHIFT");
	});

	test("filter by action LOGIN_FAILED", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		await pickFilter(page, "Semua Aksi", "Login gagal");
		await expect(page).toHaveURL(/action_type=LOGIN_FAILED/);
		await expect(bodyRows(page)).toHaveCount(failedCount);
	});

	test("changing a filter resets the page to 1", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.goto("/id/activity-logs?page=3&limit=20");
		await expect(page.getByText("Halaman 3 dari 6")).toBeVisible();
		await pickFilter(page, "Semua Aksi", "Login gagal");
		await expect(page).toHaveURL(/page=1(&|$)/);
		await expect(bodyRows(page).first()).toBeVisible();
		await expect(page.getByText("Halaman 1 dari 1")).toHaveCount(0);
		await expect(page.getByRole("button", { name: /Selanjutnya/ })).toHaveCount(
			0,
		);
	});

	test("search is sent to the server, matches beyond the loaded page and resets to page 1", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		const urls: string[] = [];
		page.on("request", (r) => urls.push(r.url()));
		await page.goto("/id/activity-logs?page=3&limit=20");
		await expect(page.getByText("Halaman 3 dari 6")).toBeVisible();
		await page.getByPlaceholder(/Cari detail/i).fill("ENT-119");
		await expect(page).toHaveURL(/page=1(&|$)/);
		await expect(page).toHaveURL(/search=ENT-119/);
		await expect(bodyRows(page)).toHaveCount(1);
		await expect(bodyRows(page).first()).toContainText("ent-119");
		expect(urls.some((u) => u.includes("search=ENT-119"))).toBe(true);
	});

	test("search without a match shows the empty state", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.goto("/id/activity-logs?page=1&limit=20&search=zzz-none");
		await expect(page.getByText("Tidak ada hasil.")).toBeVisible();
	});

	test("date range is sent as from/to and filters rows", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		const urls: string[] = [];
		page.on("request", (r) => urls.push(r.url()));
		await page.goto(
			"/id/activity-logs?page=1&limit=20&start_date=2026-12-08&end_date=2026-12-09",
		);
		await expect(page.getByText("Tidak ada hasil.")).toBeVisible();
		expect(
			urls.some(
				(u) => u.includes("from=2026-12-08") && u.includes("to=2026-12-09"),
			),
		).toBe(true);
	});

	test("empty result keeps the empty state", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: [] });
		await page.goto("/id/activity-logs");
		await expect(page.getByText("Tidak ada hasil.")).toBeVisible();
	});

	test("server 400 shows the error toast once", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows });
		await page.route("**/api/v1/activity-logs**", (route) =>
			route.fulfill({
				status: 400,
				contentType: "application/json",
				body: JSON.stringify({ success: false, message: "Validation error" }),
			}),
		);
		await page.goto("/id/activity-logs?page=1&limit=20");
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
		await page.waitForTimeout(500);
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
	});
});
