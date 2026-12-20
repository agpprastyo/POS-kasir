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
		await page.route("**/api/v1/activity-logs?*", (route) =>
			route.fulfill({
				status: 400,
				contentType: "application/json",
				body: JSON.stringify({ success: false, message: "Validation error" }),
			}),
		);
		const failed = page.waitForResponse(
			(r) => r.url().includes("/activity-logs?") && r.status() === 400,
		);
		await page.goto("/id/activity-logs?page=1&limit=20");
		await failed;
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
	});

	const users = [
		{ id: "u1", name: "Admin", email: "admin@pos.test", role: "admin" },
		{ id: "u2", name: "Budi Santoso", email: "budi@kasir.test" },
		{ id: "u3", name: "Siti Aminah", email: "siti@kasir.test" },
	];
	const clearBtn = (page: import("@playwright/test").Page) =>
		page.getByRole("button", { name: "Hapus Filter" });

	// PNTC: LOG-W11
	test("user combobox searches by name or email and narrows the list", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows, users });
		const urls: string[] = [];
		page.on("request", (r) => urls.push(r.url()));
		await page.goto("/id/activity-logs?page=1&limit=20");
		await page.getByRole("combobox", { name: "Filter pengguna" }).click();
		await page.getByPlaceholder("Cari nama atau email...").fill("kasir.test");
		await expect(page.getByRole("option")).toHaveCount(3); // All + Budi + Siti
		await page.getByPlaceholder("Cari nama atau email...").fill("budi");
		await expect(
			page.getByRole("option", { name: /Budi Santoso/ }),
		).toBeVisible();
		await expect(page.getByRole("option", { name: /Siti/ })).toHaveCount(0);
		expect(urls.some((u) => u.includes("/activity-logs/users?q=budi"))).toBe(
			true,
		);
		await page.getByPlaceholder("Cari nama atau email...").fill("admin");
		await page.getByRole("option", { name: /Admin/ }).click();
		await expect(page).toHaveURL(/user_id=u1/);
		await expect(
			page.getByRole("combobox", { name: "Filter pengguna" }),
		).toHaveText("Admin");
		expect(urls.some((u) => u.includes("userId=u1"))).toBe(true);
		await page.getByRole("combobox", { name: "Filter pengguna" }).click();
		await page.getByRole("option", { name: "Semua Pengguna" }).click();
		await expect(page).not.toHaveURL(/user_id/);
	});

	// PNTC: LOG-W12
	test("clear filters resets every filter and then disappears", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows, users });
		await page.goto(
			"/id/activity-logs?page=2&limit=20&user_id=u1&entity_type=SHIFT&search=ent",
		);
		await expect(clearBtn(page)).toBeVisible();
		await clearBtn(page).click();
		await expect(page).toHaveURL(/page=1&limit=10$/);
		await expect(page.getByPlaceholder(/Cari detail/i)).toHaveValue("");
		await expect(
			page.getByRole("combobox", { name: "Filter pengguna" }),
		).toHaveText("Semua Pengguna");
		await expect(clearBtn(page)).toHaveCount(0);
	});

	// PNTC: LOG-W13
	test("no clear button with default filters, also with a custom page and limit", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: rows, users });
		await page.goto("/id/activity-logs?page=2&limit=20");
		await expect(page.getByText("Halaman 2 dari 6")).toBeVisible();
		await expect(clearBtn(page)).toHaveCount(0);
	});

	const detailRows = [
		{
			id: "d1",
			userId: "u1",
			userName: "Admin",
			actionType: "UPDATE",
			entityType: "PRODUCT",
			entityId: "ent-detail",
			details: JSON.stringify({
				fields: ["name", "price"],
				note: "<img src=x onerror=alert(1)>",
			}),
			createdAt: "2026-12-07 10:00:00",
		},
		{ ...rows[0], id: "d2", entityId: "ent-null", details: null },
		{ ...rows[0], id: "d3", entityId: "ent-bad", details: "{not json" },
	];
	const openRow = async (
		page: import("@playwright/test").Page,
		entityId: string,
	) => {
		await bodyRows(page)
			.filter({ hasText: entityId })
			.getByRole("button", { name: "Lihat detail" })
			.click();
		return page.getByRole("dialog");
	};

	// PNTC: LOG-W14
	test("row details open in a drawer with every field, Esc closes and focus returns", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "admin",
			activityLogs: detailRows,
			users,
		});
		await page.goto("/id/activity-logs?page=1&limit=20");
		const drawer = await openRow(page, "ent-detail");
		await expect(drawer).toContainText("Detail log");
		await expect(drawer).toContainText("Admin");
		await expect(drawer).toContainText("admin@pos.test");
		await expect(drawer).toContainText("ent-detail");
		await expect(drawer).toContainText("Ubah");
		await expect(drawer).toContainText("Produk");
		await expect(drawer.locator("dt")).toHaveText(["fields", "note"]);
		await expect(
			drawer.getByText("<img src=x onerror=alert(1)>"),
		).toBeVisible();
		await expect(drawer.locator("img")).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(drawer).toHaveCount(0);
		await expect(
			bodyRows(page)
				.filter({ hasText: "ent-detail" })
				.getByRole("button", { name: "Lihat detail" }),
		).toBeFocused();
	});

	// PNTC: LOG-W15
	test("clicking the row itself opens the drawer", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: detailRows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		await bodyRows(page).filter({ hasText: "ent-detail" }).click();
		await expect(page.getByRole("dialog")).toContainText("ent-detail");
	});

	// PNTC: LOG-W16
	test("copy button puts the raw details JSON on the clipboard", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: detailRows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		await page.evaluate(() => {
			(window as unknown as { copied: string }).copied = "";
			Object.defineProperty(navigator, "clipboard", {
				value: {
					writeText: async (v: string) => {
						(window as unknown as { copied: string }).copied = v;
					},
				},
			});
		});
		const drawer = await openRow(page, "ent-detail");
		await drawer.getByRole("button", { name: "Salin JSON" }).click();
		await expect(page.locator("[data-sonner-toast]")).toContainText(
			"Detail disalin",
		);
		const copied = await page.evaluate(
			() => (window as unknown as { copied: string }).copied,
		);
		expect(JSON.parse(copied).fields).toEqual(["name", "price"]);
	});

	// PNTC: LOG-N15
	test("null details show the empty note and no copy button", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: detailRows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		const drawer = await openRow(page, "ent-null");
		await expect(drawer).toContainText("Tidak ada detail tambahan");
		await expect(
			drawer.getByRole("button", { name: "Salin JSON" }),
		).toHaveCount(0);
	});

	// PNTC: LOG-N14
	test("malformed JSON details show the raw text without crashing", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "admin", activityLogs: detailRows });
		await page.goto("/id/activity-logs?page=1&limit=20");
		const drawer = await openRow(page, "ent-bad");
		await expect(drawer.locator("pre")).toHaveText("{not json");
		await page.keyboard.press("Escape");
		await expect(bodyRows(page).first()).toBeVisible();
	});
});
