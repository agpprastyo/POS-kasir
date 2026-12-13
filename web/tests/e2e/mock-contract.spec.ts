import { z } from "zod";
import {
	order,
	orderWithItems,
	product,
	shift,
	stockHistory,
} from "../../../shared/src/index";
import { mockApi } from "./support/mock-api";
import { expect, test } from "./support/test";

/**
 * The mock must not drift from the real API (#249): every shape the mock
 * serves here is parsed with the same `shared/` schemas the real-API contract
 * suite (`tests/e2e/contract/`) uses. A failure here means fix the mock, not
 * the schema.
 */
async function api(
	page: import("@playwright/test").Page,
	method: string,
	path: string,
	body?: unknown,
	headers?: Record<string, string>,
) {
	return page.evaluate(
		async ({ method, path, body, headers }) => {
			const res = await fetch(path, {
				method,
				headers: {
					"Content-Type": "application/json",
					...headers,
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			return { status: res.status, body: await res.json() };
		},
		{ method, path, body, headers },
	);
}

function expectData<T>(
	res: { status: number; body: unknown },
	schema: z.ZodType<T>,
	status = 200,
): T {
	expect(res.status).toBe(status);
	const parsed = schema.safeParse((res.body as { data?: unknown })?.data);
	expect(
		parsed.success,
		parsed.success
			? ""
			: `${JSON.stringify(parsed.error.issues)} in ${JSON.stringify(res.body)}`,
	).toBe(true);
	if (!parsed.success) throw new Error("unreachable");
	return parsed.data;
}

test.describe("mock API matches the shared contract", () => {
	test("products, current shift and payment methods parse", async ({
		page,
	}) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/login");

		const products = expectData(
			await api(page, "GET", "/api/v1/products"),
			z.array(product),
		);
		expect(products.length).toBeGreaterThan(0);

		const current = expectData(
			await api(page, "GET", "/api/v1/shifts/current"),
			shift.nullable(),
		);
		expect(current?.status).toBe("open");

		const methods = expectData(
			await api(page, "GET", "/api/v1/payment-methods"),
			z.array(
				z.object({
					id: z.number(),
					name: z.string(),
					isActive: z.boolean(),
				}),
			),
		);
		expect(methods.map((m) => m.name)).toContain("Tunai");
	});

	test("order create and cash payment parse", async ({ page }) => {
		await mockApi(page, { signedInAs: "cashier" });
		await page.goto("/id/login");

		const created = expectData(
			await api(
				page,
				"POST",
				"/api/v1/orders",
				{
					type: "dine_in",
					items: [{ productId: "p-1", quantity: 1 }],
				},
				{ "Idempotency-Key": "mock-contract-1" },
			),
			orderWithItems,
			201,
		);
		expect(created.items).toHaveLength(1);

		const paid = expectData(
			await api(
				page,
				"POST",
				`/api/v1/orders/${created.id}/pay/manual`,
				{ paymentMethodId: 1, cashReceived: 20_000 },
				{ "Idempotency-Key": "mock-contract-2" },
			),
			order,
		);
		expect(paid.status).toBe("paid");
		expect(paid.changeDue).toBe(5_000);
	});

	test("stock edit writes a history row that parses", async ({ page }) => {
		await mockApi(page, { signedInAs: "manager" });
		await page.goto("/id/login");

		const patched = expectData(
			await api(page, "PATCH", "/api/v1/products/p-1", { stock: 42 }),
			product,
		);
		expect(patched.stock).toBe(42);

		const history = expectData(
			await api(page, "GET", "/api/v1/products/p-1/stock-history"),
			z.array(stockHistory),
		);
		expect(history[0]?.changeAmount).toBe(32);
		expect(history[0]?.createdAt).toMatch(
			/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/,
		);
	});
});
