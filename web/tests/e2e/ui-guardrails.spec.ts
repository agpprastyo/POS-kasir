import type { Page } from "@playwright/test";
import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

// UI Slop & Mobile-First Runtime Guardrails (traced to #840-#859).
// Closes blind spots in overflow.spec.ts (which skips `overflow-x: auto` tables)
// and enforces mobile ergonomics using strict ratchets:
// - Any NEW screen violating a budget fails CI immediately.
// - Once a tracked issue is fixed, the test fails until its entry is removed
//   from the baseline set below (ratchet may only shrink).

const MOBILE = { width: 375, height: 812 };
const STAMP = "2026-12-06 10:00:00";

const FIXTURE_DATA = {
	orders: ["paid", "open"].map((status, i) => ({
		id: `o-${i}`,
		orderNumber: `ORD-00${i + 1}`,
		status,
		type: "dine_in",
		netTotal: 25000,
		createdAt: STAMP,
		items: [{ productName: "Kopi Susu", quantity: 2, priceAtSale: 15000 }],
	})),
	customers: [
		{
			id: "c-1",
			name: "Budi Santoso",
			phone: "081234567890",
			email: "budi@contoh.id",
			address: "Jl. Merdeka No. 10, Bandung",
			createdAt: STAMP,
		},
	],
	users: [
		{
			id: "u-1",
			name: "Admin Utama",
			email: "admin@contoh.id",
			role: "admin",
			isActive: 1,
			createdAt: STAMP,
		},
	],
	promotions: [
		{
			id: "pr-1",
			name: "Diskon Akhir Pekan",
			description: "Potongan 10% semua minuman",
			discountType: "percentage",
			discountValue: 10,
			isActive: true,
			startDate: null,
			endDate: null,
			createdAt: STAMP,
		},
	],
	activityLogs: [
		{
			id: "l-1",
			userId: "u-1",
			userName: "Admin Utama",
			actionType: "CREATE",
			entityType: "PRODUCT",
			entityId: "p-1",
			details: JSON.stringify({ name: "Kopi Susu" }),
			createdAt: STAMP,
		},
	],
	stockHistory: {
		"p-1": [
			{
				id: "h-1",
				productId: "p-1",
				changeAmount: -2,
				previousStock: 12,
				newStock: 10,
				reason: "Penjualan ORD-001",
				createdAt: STAMP,
			},
		],
	},
};

const OPERATIONAL_PATHS = [
	"/id",
	"/id/order",
	"/id/product",
	"/id/product/p-1",
	"/id/transactions?status=all",
	"/id/customers",
	"/id/users",
	"/id/promotions",
	"/id/activity-logs",
	"/id/reports",
	"/id/settings",
	"/id/account",
];

// Guard 1 ratchet: routes currently rendering a wide HTML <table> (> 375px) on
// mobile even inside an `overflow-x: auto` wrapper. Remove each route once its
// mobile card view lands (#843, #848).
const MOBILE_WIDE_TABLE_BASELINE = new Set<string>([
	"/id/activity-logs",
	"/id/settings",
]);

// Guard 2 ratchet: CRUD list routes whose first data item starts below 280px
// (> 35% of an 812px phone viewport eaten by chrome/filters). Remove each route
// once mobile chrome compression lands (#858).
const MOBILE_CHROME_BUDGET_PX = 280;
const MOBILE_CRUD_CHROME_CHECKS: { path: string; firstItemText: string }[] = [
	{ path: "/id/product", firstItemText: "Kopi Susu" },
	{ path: "/id/transactions?status=all", firstItemText: "ORD-001" },
	{ path: "/id/customers", firstItemText: "Budi Santoso" },
	{ path: "/id/users", firstItemText: "Admin Utama" },
	{ path: "/id/promotions", firstItemText: "Diskon Akhir Pekan" },
	{ path: "/id/activity-logs", firstItemText: "Admin Utama" },
];
const MOBILE_CHROME_BASELINE = new Set<string>([
	"/id/product",
	"/id/transactions?status=all",
	"/id/customers",
	"/id/users",
	"/id/activity-logs",
]);

// Guard 3 ratchet: routes currently requesting hardcoded external demo assets
// (#847). Static check in design/check-ui-slop.sh enforces shrinking; runtime
// skips only tracked routes so online/offline runners stay deterministic.
const EXTERNAL_DEMO_IMAGE_BASELINE = new Set<string>(["/id/account"]);

// Guard 4 ratchet: routes currently overflowing a mobile [role="tablist"] on
// 375px width. Remove each route once its TabsList fits without overflow.
const MOBILE_TAB_OVERFLOW_BASELINE = new Set<string>([
	"/id/reports",
	"/id/settings",
]);

const findWideTables = (page: Page) =>
	page.evaluate(() => {
		const wide: string[] = [];
		for (const table of document.querySelectorAll("main table")) {
			const rect = table.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) continue;
			const parent = table.parentElement;
			const containerW = parent
				? parent.getBoundingClientRect().width
				: window.innerWidth;
			if (table.scrollWidth > containerW + 8) {
				wide.push(
					`table ${Math.round(table.scrollWidth)}px > container ${Math.round(containerW)}px`,
				);
			}
		}
		return wide;
	});

const findExternalDemoImages = (page: Page) =>
	page.evaluate(() => {
		const bad: string[] = [];
		for (const img of document.querySelectorAll("img")) {
			const src = img.getAttribute("src") ?? "";
			if (/github\.com\/shadcn\.png/i.test(src)) {
				bad.push(src);
			}
		}
		return bad;
	});

const findHeavyHeadingOrBlur = (page: Page) =>
	page.evaluate(() => {
		const issues: string[] = [];
		for (const el of document.querySelectorAll("main *")) {
			const rect = el.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) continue;
			const s = getComputedStyle(el);
			const weight = Number.parseInt(s.fontWeight, 10);
			if (weight >= 800) {
				issues.push(
					`font-weight ${weight} on <${el.tagName.toLowerCase()}> "${(el.textContent ?? "").trim().slice(0, 24)}"`,
				);
			}
		}
		return issues;
	});

const findTabIssues = (page: Page) =>
	page.evaluate(() => {
		const issues: string[] = [];
		for (const list of document.querySelectorAll('main [role="tablist"]')) {
			const rect = list.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) continue;
			if (list.scrollWidth > list.clientWidth + 2) {
				issues.push(
					`tablist overflow: ${Math.round(list.scrollWidth)}px > ${Math.round(list.clientWidth)}px`,
				);
			}
			const active = list.querySelector('[role="tab"][aria-selected="true"]');
			if (!active) continue;
			for (const span of active.querySelectorAll("span")) {
				const sRect = span.getBoundingClientRect();
				if (sRect.width === 0 || sRect.height === 0) continue;
				const range = document.createRange();
				range.selectNodeContents(span);
				if (range.getClientRects().length > 1) {
					issues.push(
						`active tab wrapped: "${(span.textContent ?? "").trim().slice(0, 24)}"`,
					);
				}
			}
		}
		return issues;
	});

test.describe("UI slop & mobile-first runtime guardrails (375x812)", () => {
	test.beforeEach(async ({ page }) => {
		await page.setViewportSize(MOBILE);
		await mockApi(page, { signedInAs: "admin", ...FIXTURE_DATA });
	});

	for (const path of OPERATIONAL_PATHS) {
		test(`mobile wide-table, demo-asset, and font-weight guard: ${path}`, async ({
			page,
		}) => {
			await page.goto(path);
			await expect(page.locator("main")).toBeVisible();
			// Wait for initial data render before measuring layout.
			await page.waitForLoadState("networkidle").catch(() => undefined);

			const wide = await findWideTables(page);
			if (MOBILE_WIDE_TABLE_BASELINE.has(path)) {
				expect(
					wide.length,
					`${path} no longer has a wide mobile table — remove it from MOBILE_WIDE_TABLE_BASELINE in ui-guardrails.spec.ts`,
				).toBeGreaterThan(0);
			} else {
				expect(
					wide,
					`New wide mobile table on ${path}: add a < md card view (see docs/design-system.md)`,
				).toEqual([]);
			}

			if (!EXTERNAL_DEMO_IMAGE_BASELINE.has(path)) {
				expect(await findExternalDemoImages(page)).toEqual([]);
			}
			expect(await findHeavyHeadingOrBlur(page)).toEqual([]);
			const tabIssues = await findTabIssues(page);
			if (MOBILE_TAB_OVERFLOW_BASELINE.has(path)) {
				expect(
					tabIssues.length,
					`${path} no longer has mobile tab issues — remove it from MOBILE_TAB_OVERFLOW_BASELINE in ui-guardrails.spec.ts`,
				).toBeGreaterThan(0);
			} else {
				expect(
					tabIssues,
					`Mobile tabs issue on ${path}: TabsList must fit 375px and active tab text stay single-line`,
				).toEqual([]);
			}
		});
	}

	for (const { path, firstItemText } of MOBILE_CRUD_CHROME_CHECKS) {
		test(`mobile CRUD above-the-fold chrome budget (<= ${MOBILE_CHROME_BUDGET_PX}px): ${path}`, async ({
			page,
		}) => {
			await page.goto(path);
			const firstItem = page.locator("main").getByText(firstItemText).first();
			await expect(firstItem).toBeVisible({ timeout: 5000 });
			const box = await firstItem.boundingBox();
			const firstY = Math.round(box?.y ?? 999);

			if (MOBILE_CHROME_BASELINE.has(path)) {
				expect(
					firstY,
					`${path} now fits within ${MOBILE_CHROME_BUDGET_PX}px (got ${firstY}px) — remove it from MOBILE_CHROME_BASELINE`,
				).toBeGreaterThan(MOBILE_CHROME_BUDGET_PX);
			} else {
				expect(
					firstY,
					`Mobile chrome too tall on ${path}: first data item starts at ${firstY}px (> ${MOBILE_CHROME_BUDGET_PX}px)`,
				).toBeLessThanOrEqual(MOBILE_CHROME_BUDGET_PX);
			}
		});
	}

	test("mobile FormSheet stays within 375px viewport width without horizontal overflow", async ({
		page,
	}) => {
		await page.goto("/id/product");
		await page.getByRole("button", { name: /Tambah Produk/ }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		await expect(async () => {
			const box = await dialog.boundingBox();
			expect(box).not.toBeNull();
			expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
				MOBILE.width + 1,
			);
			const sw = await page.evaluate(
				() => document.documentElement.scrollWidth,
			);
			expect(sw).toBeLessThanOrEqual(MOBILE.width);
		}).toPass({ timeout: 5000 });
	});
});
