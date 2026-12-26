import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

test.describe("Reports date params (#202)", () => {
	// Pin timezone and clock so mock data never drifts across UTC/WIB midnight.
	test.use({ timezoneId: "Asia/Jakarta" });

	test("dashboard and reports send startDate/endDate and show data", async ({
		page,
	}) => {
		const fixedTime = new Date("2026-12-10T03:00:00Z");
		await page.clock.setFixedTime(fixedTime);
		await mockApi(page, {
			signedInAs: "admin",
			reports: {
				"/reports/dashboard-summary": {
					totalOrders: 7,
					totalRevenue: 123000,
					lowStockCount: 1,
				},
				"/reports/sales": [
					{ createdAt: fixedTime.toISOString(), netTotal: 45000 },
				],
			},
		});
		await page.goto("/id");
		await expect(page.getByText("Rp 123.000").first()).toBeVisible();
		await page.goto("/id/reports");
		await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
		await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
	});
});

test.describe("Reports default range (#227)", () => {
	// Presets use the browser clock; run as a Jakarta till.
	test.use({ timezoneId: "Asia/Jakarta" });

	test("opening reports requests today only, 30 days preset stays", async ({
		page,
	}) => {
		// 03:00 on 10 Dec in Asia/Jakarta is still 9 Dec in UTC: today must follow Jakarta.
		await page.clock.setFixedTime(new Date("2026-12-09T20:00:00Z"));
		await mockApi(page, { signedInAs: "admin" });
		const urls: URL[] = [];
		page.on("request", (r) => {
			const u = new URL(r.url());
			if (u.pathname.startsWith("/api/v1/reports/")) urls.push(u);
		});
		await page.goto("/id/reports");
		await expect(page.getByRole("heading", { name: "Laporan" })).toBeVisible();
		await expect.poll(() => urls.length).toBeGreaterThan(0);
		const ranged = urls.filter((u) => u.searchParams.has("startDate"));
		expect(ranged.length).toBeGreaterThan(0);
		for (const u of ranged) {
			expect(u.searchParams.get("startDate")).toBe("2026-12-10");
			expect(u.searchParams.get("endDate")).toBe("2026-12-10");
		}

		urls.length = 0;
		await page.locator("#date").click();
		await page.getByRole("button", { name: /30 Hari/ }).click();
		await expect
			.poll(() => urls.find((u) => u.searchParams.has("startDate")))
			.toBeTruthy();
		const last = urls.filter((u) => u.searchParams.has("startDate")).at(-1);
		expect(last?.searchParams.get("endDate")).toBe("2026-12-10");
		expect(last?.searchParams.get("startDate")).toBe("2026-11-11");
	});
});
