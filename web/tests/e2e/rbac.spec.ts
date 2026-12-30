import { mockApi, type Role } from "./support/mock-api";
import { expect, test } from "./support/test";

const PROMO = {
	id: "pr-1",
	name: "Diskon Akhir Tahun",
	description: null,
	discountType: "percentage",
	discountValue: 10,
	maxDiscountAmount: 5000,
	minOrderAmount: 20000,
	isActive: true,
	startDate: null,
	endDate: null,
	deletedAt: null,
};

const MENU = {
	Ringkasan: ["admin", "manager", "cashier"],
	Kasir: ["admin", "manager", "cashier"],
	Transaksi: ["admin", "manager", "cashier"],
	Pelanggan: ["admin", "manager", "cashier"],
	Akun: ["admin", "manager", "cashier"],
	Produk: ["admin", "manager", "cashier"],
	Promosi: ["admin", "manager", "cashier"],
	Laporan: ["admin", "manager"],
	Pengguna: ["admin", "manager"],
	Pengaturan: ["admin", "manager", "cashier"],
	"Log Aktivitas": ["admin"],
} as Record<string, Role[]>;

// the cashier preset holds data.read: product, promotion and category lists open read-only (#651)
const ADMIN_PAGES = ["/id/users", "/id/reports", "/id/activity-logs"];

test.describe("RBAC sidebar", () => {
	for (const role of ["admin", "manager", "cashier"] as Role[]) {
		test(`${role} sees only permitted menu items`, async ({ page }) => {
			await mockApi(page, { signedInAs: role });
			await page.goto("/id");
			await expect(
				page.getByRole("link", { name: "Kasir" }).first(),
			).toBeVisible();
			for (const [label, roles] of Object.entries(MENU)) {
				const link = page.locator("nav a", { hasText: label });
				if (roles.includes(role)) {
					await expect(link.first()).toBeVisible();
				} else {
					await expect(link).toHaveCount(0);
				}
			}
		});
	}
});

test.describe("RBAC route guard", () => {
	for (const path of ADMIN_PAGES) {
		test(`cashier on ${path} sees access denied, not login`, async ({
			page,
		}) => {
			await mockApi(page, { signedInAs: "cashier" });
			await page.goto(path);
			await expect(page).toHaveURL(/\/id\/forbidden$/);
			await expect(page.getByRole("alert")).toContainText("Akses Ditolak");
			await expect(page).not.toHaveURL(/login/);
			await page.getByRole("link", { name: "Kembali ke Beranda" }).click();
			await expect(page).toHaveURL(/\/id$/);
		});
	}

	test("manager is denied activity logs only", async ({ page }) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/activity-logs");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
		await page.goto("/id/reports");
		await expect(page).toHaveURL(/\/id\/reports$/);
	});

	test("admin opens activity logs", async ({ page }) => {
		await mockApi(page, { signedInAs: "admin" });
		await page.goto("/id/activity-logs");
		await expect(page).toHaveURL(/\/id\/activity-logs/);
	});

	test("admin sees Worker activity rows", async ({ page }) => {
		await mockApi(page, {
			signedInAs: "admin",
			activityLogs: [
				{
					id: "l1",
					userId: "u-admin",
					userName: "admin",
					actionType: "PROCESS_PAYMENT",
					entityType: "ORDER",
					entityId: "ord-123",
					details: '{"netTotal":18000}',
					createdAt: "2026-12-07 10:00:00",
				},
			],
		});
		await page.goto("/id/activity-logs");
		await expect(page.getByText("Proses pembayaran")).toBeVisible();
		await expect(page.getByText("ord-123")).toBeVisible();
	});

	test("API 403 renders the friendly page instead of a raw error", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.route("**/api/v1/users**", (route) =>
			route.fulfill({
				status: 403,
				contentType: "application/json",
				body: JSON.stringify({ message: "Forbidden: requires manager role" }),
			}),
		);
		await page.goto("/id/users");
		await expect(page.getByRole("alert")).toContainText("Akses Ditolak");
		await expect(page.getByText("Request failed with status code")).toHaveCount(
			0,
		);
	});
});

test.describe("Cashier on allowed pages", () => {
	const toast = (page: import("@playwright/test").Page) =>
		page.locator("[data-sonner-toast]");

	for (const path of ["/id", "/id/transactions"]) {
		test(`${path} makes no manager-only request and shows no 403 toast`, async ({
			page,
		}) => {
			const api = await mockApi(page, { signedInAs: "cashier" });
			await page.goto(path);
			// loaded: dashboard header renders, transactions fetch orders
			if (path === "/id")
				await expect(page.getByText("Rentang Tanggal")).toBeVisible();
			else await expect.poll(() => api.requests).toContain("GET /orders");
			await expect(page).toHaveURL(new RegExp(`${path}(\\?.*)?$`));
			expect(api.forbidden).toEqual([]);
			expect(api.requests.filter((r) => /\/(reports|users)\b/.test(r))).toEqual(
				[],
			);
			await expect(toast(page)).toHaveCount(0);
			await expect(page.getByText("Anda tidak memiliki izin")).toHaveCount(0);
		});
	}

	for (const [path, text] of [
		["/id/order", "Kasir"],
		["/id/transactions", "Transaksi"],
		["/id/customers", "Pelanggan"],
		["/id/account", "Akun"],
	]) {
		test(`cashier can open ${path}`, async ({ page }) => {
			await mockApi(page, { signedInAs: "cashier" });
			await page.goto(path);
			await expect(page).toHaveURL(new RegExp(`${path}`));
			await expect(page).not.toHaveURL(/forbidden|login/);
			await expect(page.getByText(text).first()).toBeVisible();
		});
	}

	test("manager on /id still loads reports (mock enforces role)", async ({
		page,
	}) => {
		const api = await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id");
		await expect
			.poll(() => api.requests.some((r) => r.includes("/reports/")))
			.toBe(true);
		expect(api.forbidden).toEqual([]);
	});

	test("duplicate 403s collapse into a single toast", async ({ page }) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.route("**/api/v1/reports/**", (route) =>
			route.fulfill({
				status: 403,
				contentType: "application/json",
				body: JSON.stringify({ message: "Forbidden" }),
			}),
		);
		await page.goto("/id");
		await expect(
			page.getByText("Anda tidak memiliki izin untuk tindakan ini."),
		).toHaveCount(1);
	});
});

test.describe("Session handling", () => {
	test("unauthenticated deep link to an admin page goes to login", async ({
		page,
	}) => {
		await mockApi(page);
		await page.goto("/id/product");
		await expect(page).toHaveURL(/\/id\/login$/);
	});

	test("401 from the API during a session returns to login", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/order");
		await page.route("**/api/v1/products**", (route) =>
			route.fulfill({
				status: 401,
				contentType: "application/json",
				body: JSON.stringify({ message: "Unauthorized" }),
			}),
		);
		await page.reload();
		await expect(page).toHaveURL(/\/id\/login/);
	});
});

// PNTC: AUTH-P62 AUTH-P63 AUTH-N99
test.describe("Permission-driven entry points (#651)", () => {
	const ENTRY = ["Kasir", "Transaksi"];
	const POS_CALLS = /\/(orders|shifts|payment-methods|cancellation-reasons)\b/;

	const sockets = (page: import("@playwright/test").Page) => {
		const urls: string[] = [];
		page.on("websocket", (ws) => urls.push(ws.url()));
		return urls;
	};

	test("AUTH-N99 read-only role (data.read) sees no checkout, shift or history entry and makes no POS call", async ({
		page,
	}) => {
		const ws = sockets(page);
		const api = await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: { role: "Pembaca", permissions: ["data.read"] },
		});
		await page.goto("/id");
		await expect(
			page.locator("nav a", { hasText: "Pelanggan" }).first(),
		).toBeVisible();
		for (const label of ENTRY)
			await expect(page.locator("nav a", { hasText: label })).toHaveCount(0);
		await expect(page.getByRole("button", { name: /Mesin Kasir/ })).toHaveCount(
			0,
		);
		for (const path of ["/id/order", "/id/transactions"]) {
			await page.goto(path);
			await expect(page).toHaveURL(/\/id\/forbidden$/);
		}
		expect(api.requests.filter((r) => POS_CALLS.test(r))).toEqual([]);
		expect(ws).toEqual([]);
	});

	test("AUTH-N99 empty role keeps only Ringkasan and Akun, no API call beyond login and /me", async ({
		page,
	}) => {
		const ws = sockets(page);
		const api = await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: { role: "Kosong", permissions: [] },
		});
		await page.goto("/id");
		await expect(
			page.locator("nav a", { hasText: "Akun" }).first(),
		).toBeVisible();
		for (const label of [...ENTRY, "Pelanggan", "Produk", "Laporan"])
			await expect(page.locator("nav a", { hasText: label })).toHaveCount(0);
		await page.goto("/id/customers");
		await expect(page).toHaveURL(/\/id\/forbidden$/);
		expect(
			api.requests.filter(
				(r) =>
					POS_CALLS.test(r) || /\/(customers|products|categories)\b/.test(r),
			),
		).toEqual([]);
		expect(ws).toEqual([]);
	});

	test("AUTH-P62 role with pos.use only reaches checkout, shift and history, not the customer list", async ({
		page,
	}) => {
		const ws = sockets(page);
		await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: { role: "Kasir Saja", permissions: ["pos.use"] },
		});
		await page.goto("/id");
		await expect(
			page.getByRole("button", { name: /Mesin Kasir/ }).first(),
		).toBeVisible();
		// Orders poll over HTTP (issue 672), so no WebSocket is opened even with pos.use.
		expect(ws).toEqual([]);
		for (const label of ENTRY)
			await expect(
				page.locator("nav a", { hasText: label }).first(),
			).toBeVisible();
		await expect(page.locator("nav a", { hasText: "Pelanggan" })).toHaveCount(
			0,
		);
		await page.goto("/id/order");
		await expect(page).toHaveURL(/\/id\/order$/);
	});

	test("AUTH-P63 data.read-only role opens the product and promotion lists with no create, edit or delete control", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: { role: "Pembaca", permissions: ["data.read"] },
			promotions: [PROMO],
		});
		await page.goto("/id/product");
		await expect(page).toHaveURL(/\/id\/product/);
		await expect(page.getByText("Kopi Susu").first()).toBeVisible();
		await expect(
			page.getByRole("button", { name: /Tambah Produk/ }),
		).toHaveCount(0);
		await page.goto("/id/promotions");
		await expect(page).toHaveURL(/\/id\/promotions/);
		await expect(page.locator("table").getByText(PROMO.name)).toBeVisible();
		for (const name of [/Tambah/, /Ubah/, /Hapus/])
			await expect(page.getByRole("button", { name })).toHaveCount(0);
		await page.goto("/id/settings?tab=category");
		await expect(page).toHaveURL(/\/id\/settings/);
		await expect(page.getByRole("tab", { name: "Kategori" })).toBeVisible();
		for (const name of [/Tambah/, /Ubah/, /Hapus/])
			await expect(page.getByRole("button", { name })).toHaveCount(0);
		for (const tab of [
			"Printer",
			"Backup",
			"Metode Pembayaran",
			"Alasan Pembatalan",
		])
			await expect(page.getByRole("tab", { name: tab })).toHaveCount(0);
	});

	test("AUTH-P63 product.read-only role opens the product list and detail without any category call", async ({
		page,
	}) => {
		const api = await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: { role: "Baca Produk", permissions: ["product.read"] },
		});
		// the API answers 403 to GET /categories for this role
		await page.route("**/api/v1/categories", (route) =>
			route.fulfill({ status: 403, json: { message: "Forbidden" } }),
		);
		const denied: string[] = [];
		page.on("response", (r) => r.status() === 403 && denied.push(r.url()));
		await page.goto("/id/product");
		await expect(page.getByText("Kopi Susu").first()).toBeVisible();
		await page.goto("/id/product/p-1");
		await expect(page).toHaveURL(/\/id\/product\/p-1/);
		await expect(
			page.getByRole("heading", { name: "Kopi Susu" }),
		).toBeVisible();
		expect(denied).toEqual([]);
		expect(api.forbidden).toEqual([]);
		expect(api.requests.filter((r) => /\/categories/.test(r))).toEqual([]);
	});
});

test.describe("customer delete dialog", () => {
	const open = async (page: Parameters<typeof mockApi>[0], status: number) => {
		await mockApi(page, {
			signedInAs: "admin",
			customers: [{ id: "c-1", name: "Budi Santoso", phone: "08123456789" }],
		});
		const calls: string[] = [];
		await page.route("**/api/v1/customers/c-1", (route) => {
			if (route.request().method() !== "DELETE") return route.fallback();
			calls.push(route.request().method());
			return route.fulfill(
				status === 200
					? { status, json: { success: true, data: null } }
					: { status, json: { success: false, message: "denied" } },
			);
		});
		await page.goto("/id/customers");
		await page.getByRole("button", { name: "Buka menu" }).click();
		await page.getByRole("menuitem", { name: "Hapus" }).click();
		await expect(page.getByRole("alertdialog")).toContainText("Budi Santoso");
		await page
			.getByRole("alertdialog")
			.getByRole("button", { name: "Hapus" })
			.click();
		return calls;
	};

	test("CUST-P04 confirming the dialog deletes the customer", async ({
		page,
	}) => {
		const calls = await open(page, 200);
		await expect(page.getByText("Pelanggan berhasil dihapus")).toBeVisible();
		expect(calls).toHaveLength(1);
	});

	test("CUST-N11 customer with orders shows a clear message", async ({
		page,
	}) => {
		await open(page, 409);
		await expect(
			page.getByText("Pelanggan ini memiliki pesanan dan tidak dapat dihapus."),
		).toBeVisible();
	});

	test("CUST-N12 permission removed mid-session shows the no-permission message", async ({
		page,
	}) => {
		await open(page, 403);
		await expect(
			page.getByText("Anda tidak memiliki izin untuk tindakan ini."),
		).toBeVisible();
		await expect(page.getByText(/Gagal menghapus pelanggan/i)).toHaveCount(0);
		await expect(
			page.getByText("Terjadi kesalahan yang tidak terduga"),
		).toHaveCount(0);
	});

	test("CUST-N13 role without customer.delete has no delete action", async ({
		page,
	}) => {
		await mockApi(page, {
			signedInAs: "cashier",
			sessionUser: {
				role: "Baca Pelanggan",
				permissions: ["customer.read", "customer.update"],
			},
			customers: [{ id: "c-1", name: "Budi Santoso", phone: "08123456789" }],
		});
		await page.goto("/id/customers");
		await page.getByRole("button", { name: "Buka menu" }).click();
		await expect(page.getByRole("menuitem", { name: "Hapus" })).toHaveCount(0);
	});
});
