import {
	type APIRequestContext,
	expect,
	request as newApiContext,
	test,
} from "@playwright/test";
import { z } from "zod";
// Shared response schemas: the contract is "real API parses with these".
// Relative import: Playwright transpiles workspace sources from here.
import {
	order,
	orderWithItems,
	product,
	productDetail,
	shift,
	stockHistory,
} from "../../../../shared/src/index";

/**
 * Real-API contract suite (#249): no mocks. Talks to a local Worker
 * (`wrangler dev` + local D1, see `web/playwright.contract.config.ts`) and
 * validates every critical response against the `shared/` zod schemas the web
 * app is typed against, so an API shape change without a web update fails here.
 */
const API = process.env.CONTRACT_API_URL ?? "http://localhost:8787";
// Must match the `CORS_ORIGIN` var the contract config starts the Worker with.
const ORIGIN = process.env.CONTRACT_ORIGIN ?? "http://localhost:4175";
const PASSWORD = "contract123";

const USERS = {
	admin: "contract-admin@example.com",
	manager: "contract-manager@example.com",
	cashier: "contract-cashier@example.com",
} as const;
type Role = keyof typeof USERS;

const envelope = z.object({
	success: z.literal(true),
	message: z.string(),
	data: z.unknown(),
});

/** Asserts the success envelope, then parses `data` with a shared schema. */
async function expectData<T>(
	res: { status(): number; json(): Promise<unknown> },
	schema: z.ZodType<T>,
	status = 200,
): Promise<T> {
	expect(res.status()).toBe(status);
	const body = await res.json();
	const env = envelope.safeParse(body);
	expect(env.success, `bad envelope: ${JSON.stringify(body)}`).toBe(true);
	if (!env.success) throw new Error("unreachable");
	const parsed = schema.safeParse(env.data.data);
	expect(
		parsed.success,
		parsed.success ? "" : JSON.stringify(parsed.error.issues),
	).toBe(true);
	if (!parsed.success) throw new Error("unreachable");
	return parsed.data;
}

async function signedIn(role: Role): Promise<APIRequestContext> {
	const ctx = await newApiContext.newContext({
		baseURL: API,
		extraHTTPHeaders: { Origin: ORIGIN },
	});
	const res = await ctx.post("/api/auth/sign-in/email", {
		data: { email: USERS[role], password: PASSWORD },
	});
	expect(res.status(), await res.text()).toBe(200);
	const body = (await res.json()) as { user?: { email?: string } };
	expect(body.user?.email).toBe(USERS[role]);
	return ctx;
}

const call = (
	ctx: APIRequestContext,
	method: "GET" | "POST" | "PATCH",
	path: string,
	body?: unknown,
	headers?: Record<string, string>,
) => ctx.fetch(path, { method, data: body, headers });

const key = () => crypto.randomUUID();

test.describe.configure({ mode: "serial" });

test.describe("real-API contract", () => {
	test("login works for all 3 roles and the session carries the role", async () => {
		for (const role of Object.keys(USERS) as Role[]) {
			const ctx = await signedIn(role);
			const session = await ctx.get("/api/auth/get-session");
			expect(session.status()).toBe(200);
			const body = (await session.json()) as {
				user?: { email?: string; role?: string };
			};
			expect(body.user?.email).toBe(USERS[role]);
			expect(body.user?.role).toBe(role);
			// The session cookie actually opens a protected endpoint.
			const products = await call(ctx, "GET", "/api/v1/products");
			await expectData(products, z.array(product));
			await ctx.dispose();
		}

		const ctx = await newApiContext.newContext({
			baseURL: API,
			extraHTTPHeaders: { Origin: ORIGIN },
		});
		const wrong = await ctx.post("/api/auth/sign-in/email", {
			data: { email: USERS.cashier, password: "wrong-password" },
		});
		expect(wrong.status()).toBe(401);
		await ctx.dispose();
	});

	test("shift opens and closes with the shared shift shape", async () => {
		const ctx = await signedIn("cashier");
		// Leftover open shift from a crashed earlier run: close it first.
		const current = await expectData(
			await call(ctx, "GET", "/api/v1/shifts/current"),
			shift.nullable(),
		);
		if (current) {
			await call(ctx, "POST", "/api/v1/shifts/end", { endingCash: 0 });
		}

		const started = await expectData(
			await call(ctx, "POST", "/api/v1/shifts/start", {
				startingCash: 100_000,
			}),
			shift,
			201,
		);
		expect(started.status).toBe("open");
		expect(started.startingCash).toBe(100_000);
		expect(started.endTime).toBeNull();

		const open = await expectData(
			await call(ctx, "GET", "/api/v1/shifts/current"),
			shift.nullable(),
		);
		expect(open?.id).toBe(started.id);

		const closed = await expectData(
			await call(ctx, "POST", "/api/v1/shifts/end", { endingCash: 100_000 }),
			shift,
		);
		expect(closed.status).toBe("closed");
		expect(closed.expectedCash).toBe(100_000);
		expect(closed.endTime).not.toBeNull();
		await ctx.dispose();
	});

	test("cash checkout deducts stock and writes history rows in one created_at format (#207)", async () => {
		const manager = await signedIn("manager");
		const cashier = await signedIn("cashier");

		const methodsRes = await call(cashier, "GET", "/api/v1/payment-methods");
		const methods = await expectData(
			methodsRes,
			z.array(
				z.object({
					id: z.number(),
					name: z.string(),
					isActive: z.boolean(),
				}),
			),
		);
		expect(methods).toContainEqual(
			expect.objectContaining({ id: 1, name: "Tunai" }),
		);

		const before = await expectData(
			await call(manager, "GET", "/api/v1/products/contract-p1"),
			productDetail,
		);
		// Manual adjustment first (the #207 mix: manual row, then a sale row).
		const patched = await expectData(
			await call(manager, "PATCH", "/api/v1/products/contract-p1", {
				stock: before.stock + 5,
			}),
			product,
		);
		const toMs = (s: string) =>
			Date.parse(
				/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)
					? `${s.replace(" ", "T")}Z`
					: s,
			);
		// Distinct second so the sale row is unambiguously newer: read the manual
		// row's server timestamp, then poll until the clock passes its second.
		const manual = await expectData(
			await call(manager, "GET", "/api/v1/products/contract-p1/stock-history"),
			z.array(stockHistory),
		);
		const manualSecond = Math.floor(toMs(manual[0]?.createdAt ?? "") / 1_000);
		await expect
			.poll(() => Math.floor(Date.now() / 1_000), { intervals: [50] })
			.toBeGreaterThan(manualSecond);

		const created = await expectData(
			await call(
				cashier,
				"POST",
				"/api/v1/orders",
				{
					type: "dine_in",
					items: [{ productId: "contract-p1", quantity: 1 }],
				},
				{ "Idempotency-Key": key() },
			),
			orderWithItems,
			201,
		);
		expect(created.status).toBe("open");
		expect(created.netTotal).toBe(15_000);
		expect(created.items).toHaveLength(1);

		// Cash needs an open shift (#489).
		await call(cashier, "POST", "/api/v1/shifts/end", { endingCash: 0 });
		await call(cashier, "POST", "/api/v1/shifts/start", { startingCash: 0 });
		const paid = await expectData(
			await call(
				cashier,
				"POST",
				`/api/v1/orders/${created.id}/pay/manual`,
				{ paymentMethodId: 1, cashReceived: 22_000 },
				{ "Idempotency-Key": key() },
			),
			order,
		);
		expect(paid.status).toBe("paid");
		expect(paid.cashReceived).toBe(22_000);
		expect(paid.changeDue).toBe(7_000);
		await call(cashier, "POST", "/api/v1/shifts/end", { endingCash: 0 });

		const after = await expectData(
			await call(cashier, "GET", "/api/v1/products/contract-p1"),
			productDetail,
		);
		expect(after.stock).toBe(patched.stock - 1);

		const history = await expectData(
			await call(manager, "GET", "/api/v1/products/contract-p1/stock-history"),
			z.array(stockHistory),
		);
		expect(history.length).toBeGreaterThanOrEqual(2);
		// #207: manual and sale rows must share one created_at format, newest first.
		for (const row of history) {
			expect(row.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/);
		}
		expect(new Set(history.map((r) => r.createdAt.charAt(10))).size).toBe(1);
		const times = history.map((r) => toMs(r.createdAt));
		expect(times).toEqual([...times].sort((a, b) => b - a));
		expect(history[0]?.reason).toMatch(/^Order ORD-/);
		expect(history[0]?.changeAmount).toBe(-1);
		await manager.dispose();
		await cashier.dispose();
	});

	test("cancellation with a reason restores stock", async () => {
		const cashier = await signedIn("cashier");
		const reasons = await expectData(
			await call(cashier, "GET", "/api/v1/cancellation-reasons"),
			z.array(
				z.object({
					id: z.number(),
					reason: z.string(),
					isActive: z.boolean(),
				}),
			),
		);
		const reason = reasons.find((r) => r.isActive);
		expect(reason).toBeTruthy();
		if (!reason) throw new Error("unreachable");

		const stockOf = async () =>
			(
				await expectData(
					await call(cashier, "GET", "/api/v1/products/contract-p2"),
					productDetail,
				)
			).stock;
		const stockBefore = await stockOf();

		const created = await expectData(
			await call(
				cashier,
				"POST",
				"/api/v1/orders",
				{
					type: "take_away",
					items: [{ productId: "contract-p2", quantity: 2 }],
				},
				{ "Idempotency-Key": key() },
			),
			orderWithItems,
			201,
		);
		expect(await stockOf()).toBe(stockBefore - 2);

		const cancelled = await expectData(
			await call(cashier, "POST", `/api/v1/orders/${created.id}/cancel`, {
				cancellationReasonId: reason.id,
				cancellationNotes: "E2E contract cancellation",
			}),
			order,
		);
		expect(cancelled.status).toBe("cancelled");
		expect(cancelled.cancellationReasonId).toBe(reason.id);
		expect(await stockOf()).toBe(stockBefore);
		await cashier.dispose();
	});

	test("web UI logs in and pays cash against the real API", async ({
		page,
	}) => {
		test.skip(
			!!process.env.CONTRACT_API_URL,
			"UI run needs the locally built web (see playwright.contract.config.ts)",
		);
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		// Cash needs an open shift (#489).
		const api = await signedIn("cashier");
		await call(api, "POST", "/api/v1/shifts/end", { endingCash: 0 });
		await call(api, "POST", "/api/v1/shifts/start", { startingCash: 0 });

		await page.goto("/id/login");
		await page.locator("#email").fill(USERS.cashier);
		await page.locator("#password").fill(PASSWORD);
		await page.getByRole("button", { name: "Masuk" }).click();
		await expect(page).toHaveURL(/\/id$/);

		await page.goto("/id/order");
		const card = (name: string) =>
			page
				.locator("div.cursor-pointer, div.cursor-not-allowed")
				.filter({ hasText: name });
		await card("E2E Kopi Susu").click();
		await card("E2E Teh Manis").click();
		await expect(page.getByText("2 item").first()).toBeVisible();

		await page.getByRole("button", { name: /^Bayar/ }).click();
		const dialog = page.getByRole("dialog");
		await expect(dialog).toBeVisible();
		// 15.000 + 8.000 = 23.000 against the real API.
		await expect(dialog.getByText(/23\.000/).first()).toBeVisible();
		await dialog.getByPlaceholder("Masukkan jumlah").fill("30000");
		await dialog.getByRole("button", { name: "Bayar Pesanan" }).click();

		await expect(dialog).toBeHidden();
		await expect(page.getByText("Keranjang kosong").first()).toBeVisible();
		await expect(page.getByText(/7\.000/).first()).toBeVisible();
		expect(errors).toEqual([]);
		await call(api, "POST", "/api/v1/shifts/end", { endingCash: 0 });
		await api.dispose();
	});
});
