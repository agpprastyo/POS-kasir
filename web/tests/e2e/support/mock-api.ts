import type { Page, Route } from "@playwright/test";
import { z } from "zod";

export type Role = "admin" | "manager" | "cashier";

export const USERS: Record<
	Role,
	{ email: string; password: string; name: string; role: Role }
> = {
	admin: {
		email: "admin@example.com",
		password: "passwordrahasia",
		name: "Admin",
		role: "admin",
	},
	manager: {
		email: "manager@example.com",
		password: "managerrahasia",
		name: "Manajer",
		role: "manager",
	},
	cashier: {
		email: "cashier@example.com",
		password: "kasirrahasia",
		name: "Kasir",
		role: "cashier",
	},
};

export const PRODUCTS = [
	{ id: "p-1", name: "Kopi Susu", price: 15000, stock: 10, categories: [] },
	{ id: "p-2", name: "Teh Manis", price: 8000, stock: 10, categories: [] },
	{ id: "p-3", name: "Roti Bakar", price: 12000, stock: 0, categories: [] },
];

export const CATEGORIES = [
	{ id: 1, name: "Makanan" },
	{ id: 2, name: "Minuman" },
];

export const PAYMENT_METHODS = [
	{ id: 1, name: "Cash" },
	{ id: 2, name: "QRIS" },
	{ id: 3, name: "QRIS Static" },
];

// Worker API shape (`api/src/routes/products.ts`): flat camelCase rows.
type MockProduct = Omit<(typeof PRODUCTS)[number], "categories"> & {
	categoryId?: number | null;
	costPrice?: number;
};
const workerProduct = (p: MockProduct) => ({
	id: p.id,
	name: p.name,
	price: p.price,
	stock: p.stock,
	categoryId: p.categoryId ?? null,
	costPrice: p.costPrice ?? 0,
	imageUrl: null,
	deletedAt: null,
});

// Mirrors `api/src/routes/{orders,products}.ts` zod schemas. `.strict()` makes
// unknown keys (e.g. snake_case) fail, where the real API would silently strip
// them and apply defaults: the mock must catch that instead of hiding it.
const createOrderSchema = z
	.object({
		type: z.enum(["dine_in", "take_away", "delivery"]).default("dine_in"),
		customerId: z.string().optional(),
		items: z
			.array(
				z
					.object({
						productId: z.string(),
						quantity: z.number().int().positive(),
						optionIds: z.array(z.string()).optional(),
					})
					.strict(),
			)
			.min(1),
	})
	.strict();
const payManualSchema = z
	.object({
		paymentMethodId: z.number().int().positive().optional(),
		cashReceived: z.number().int().nonnegative().optional(),
	})
	.strict();
const productSchema = z
	.object({
		name: z.string().min(1),
		categoryId: z.number().int().optional(),
		price: z.number().int().nonnegative(),
		costPrice: z.number().nonnegative().default(0),
		stock: z.number().int().nonnegative().default(0),
	})
	.strict();

type MockOrder = {
	id: string;
	orderNumber: string;
	status: "open" | "paid";
	type: string;
	grossTotal: number;
	discountAmount: number;
	netTotal: number;
	paymentMethodId: number | null;
	cashReceived: number | null;
	changeDue: number | null;
	items: unknown[];
};

const RANK: Record<Role, number> = { cashier: 1, manager: 2, admin: 3 };

// Copied by hand from `requireRole()` in `api/src/routes/*`: [method, path pattern, min role].
const GUARDS: [RegExp, RegExp, Role][] = [
	[/^.*$/, /^\/reports(\/|$)/, "manager"],
	[/^(GET)$/, /^\/users(\/[^/]+)?$/, "manager"],
	[/^(POST|DELETE)$/, /^\/users(\/.*)?$/, "admin"],
	[/^POST$/, /^\/customers$/, "manager"],
	[/^PUT$/, /^\/customers\/[^/]+$/, "manager"],
	[/^POST$/, /^\/categories$/, "manager"],
	[/^(GET|PUT|DELETE)$/, /^\/categories\/[^/]+$/, "manager"],
	[/^POST$/, /^\/products$/, "manager"],
	[/^PATCH$/, /^\/products\/[^/]+$/, "manager"],
	[/^DELETE$/, /^\/products\/[^/]+$/, "admin"],
	[/^.*$/, /^\/products\/trash/, "admin"],
	[/^POST$/, /^\/promotions$/, "manager"],
	[/^DELETE$/, /^\/promotions\/[^/]+$/, "manager"],
	[/^(PUT|POST)$/, /^\/settings\/(branding|printer)/, "admin"],
	[/^GET$/, /^\/activity-logs$/, "admin"],
];

export type MockApi = {
	/** `METHOD /path` of every `/api/v1` request that reached the mock. */
	requests: string[];
	/** Requests answered 403 because the signed-in role is below the guard. */
	forbidden: string[];
	orders: Map<string, MockOrder>;
	createOrderBodies: unknown[];
	createOrderHeaders: Record<string, string>[];
	payManualBodies: unknown[];
	productBodies: { method: string; body: unknown }[];
	products: MockProduct[];
	midtransCalls: string[];
};

const validationError = (route: Route, error: z.ZodError) =>
	route.fulfill({
		status: 400,
		contentType: "application/json",
		body: JSON.stringify({
			success: false,
			message: "Validation error",
			details: error.flatten(),
		}),
	});

const json = (route: Route, data: unknown, status = 200) =>
	route.fulfill({
		status,
		contentType: "application/json",
		body: JSON.stringify(data),
	});

/**
 * Stubs the Better Auth (`/api/auth/*`) and POS (`/api/v1/*`) backends so the
 * E2E suite runs against the built SPA only, without a live API.
 */
export async function mockApi(
	page: Page,
	opts: {
		signedInAs?: Role;
		promotions?: unknown[];
		orders?: unknown[];
		customers?: unknown[];
		/** product id -> Worker option rows (`additionalPrice`, ...) */
		options?: Record<string, unknown[]>;
	} = {},
): Promise<MockApi> {
	let session: Role | null = opts.signedInAs ?? null;
	const state: MockApi = {
		requests: [],
		forbidden: [],
		orders: new Map(),
		createOrderBodies: [],
		createOrderHeaders: [],
		payManualBodies: [],
		productBodies: [],
		products: PRODUCTS.map((p) => ({ ...p })),
		midtransCalls: [],
	};
	let orderSeq = 0;

	await page.route("**/api/auth/**", async (route) => {
		const req = route.request();
		const path = new URL(req.url()).pathname.replace(/^.*\/api\/auth/, "");

		if (path === "/get-session") {
			if (!session) return json(route, null);
			const u = USERS[session];
			return json(route, {
				user: { id: `u-${u.role}`, email: u.email, name: u.name, role: u.role },
			});
		}
		if (path === "/sign-in/email") {
			const body = req.postDataJSON() as { email: string; password: string };
			const match = Object.values(USERS).find(
				(u) => u.email === body.email && u.password === body.password,
			);
			if (!match) {
				return json(route, { message: "Invalid email or password" }, 401);
			}
			session = match.role;
			return json(route, { token: "t", user: { email: match.email } });
		}
		if (path === "/sign-out") {
			session = null;
			return json(route, { success: true });
		}
		return json(route, {});
	});

	await page.route("**/api/v1/**", async (route) => {
		const req = route.request();
		const method = req.method();
		const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, "");

		if (!session) return json(route, { message: "Unauthorized" }, 401);

		state.requests.push(`${method} ${path}`);
		const denied = GUARDS.find(
			([m, p, min]) =>
				m.test(method) && p.test(path) && RANK[session as Role] < RANK[min],
		);
		if (denied) {
			state.forbidden.push(`${method} ${path}`);
			return json(
				route,
				{ message: `Forbidden: requires ${denied[2]} role` },
				403,
			);
		}

		if (path === "/shifts/current") {
			return json(route, {
				data: { id: "s-1", start_time: new Date().toISOString() },
			});
		}
		if (path === "/payment-methods")
			return json(route, { data: PAYMENT_METHODS });
		if (path === "/customers") {
			return json(route, { data: opts.customers ?? [] });
		}
		if (path === "/cancellation-reasons") return json(route, { data: [] });
		if (path === "/promotions") {
			return json(route, { data: opts.promotions ?? [] });
		}
		if (path === "/settings/branding") {
			return json(route, { data: { app_name: "POS Kasir" } });
		}
		if (path === "/settings/printer") {
			return json(route, { data: { auto_print: false } });
		}
		if (path === "/categories") return json(route, { data: CATEGORIES });
		if (path === "/products" && method === "GET") {
			return json(route, { data: state.products.map(workerProduct) });
		}
		if (path === "/products" && method === "POST") {
			const body = req.postDataJSON();
			state.productBodies.push({ method, body });
			const parsed = productSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const product = { id: `p-${state.products.length + 1}`, ...parsed.data };
			state.products.push(product);
			return json(route, { success: true, data: workerProduct(product) }, 201);
		}
		const productId = path.match(/^\/products\/([^/]+)$/)?.[1];
		if (productId && method === "GET") {
			const found = state.products.find((p) => p.id === productId);
			if (!found) return json(route, { message: "Product not found" }, 404);
			return json(route, {
				data: {
					...workerProduct(found),
					options: opts.options?.[found.id] ?? [],
				},
			});
		}
		if (productId && method === "PATCH") {
			const body = req.postDataJSON();
			state.productBodies.push({ method, body });
			const parsed = productSchema.partial().safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const found = state.products.find((p) => p.id === productId);
			if (!found) return json(route, { message: "Product not found" }, 404);
			Object.assign(found, parsed.data);
			return json(route, { success: true, data: workerProduct(found) });
		}

		if (path === "/orders" && method === "POST") {
			const body = req.postDataJSON();
			state.createOrderBodies.push(body);
			state.createOrderHeaders.push(req.headers());
			if (!req.headers()["idempotency-key"]) {
				return json(
					route,
					{ success: false, message: "Idempotency-Key header is required" },
					400,
				);
			}
			const parsed = createOrderSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			let gross = 0;
			const items = [];
			for (const i of parsed.data.items) {
				const product = state.products.find((p) => p.id === i.productId);
				if (!product) {
					return json(
						route,
						{ success: false, message: `Product ${i.productId} not found` },
						404,
					);
				}
				const picked = (opts.options?.[product.id] ?? []) as {
					id: string;
					additionalPrice: number;
				}[];
				const extra = (i.optionIds ?? []).reduce(
					(sum, id) =>
						sum + (picked.find((o) => o.id === id)?.additionalPrice ?? 0),
					0,
				);
				gross += (product.price + extra) * i.quantity;
				items.push({
					id: `oi-${items.length + 1}`,
					productId: product.id,
					productName: product.name,
					quantity: i.quantity,
					priceAtSale: product.price + extra,
					subtotal: (product.price + extra) * i.quantity,
					netSubtotal: (product.price + extra) * i.quantity,
				});
			}
			const order: MockOrder = {
				id: `o-${++orderSeq}`,
				orderNumber: `ORD-${orderSeq}`,
				status: "open",
				type: parsed.data.type,
				grossTotal: gross,
				discountAmount: 0,
				// Worker has no tax: netTotal = grossTotal - discountAmount.
				netTotal: gross,
				paymentMethodId: null,
				cashReceived: null,
				changeDue: null,
				items,
			};
			state.orders.set(order.id, order);
			return json(route, { success: true, data: order }, 201);
		}
		if (path === "/orders" && method === "GET" && opts.orders) {
			return json(route, { data: opts.orders });
		}
		const orderMatch = path.match(/^\/orders\/([^/]+)(\/.*)?$/);
		if (orderMatch) {
			const order = state.orders.get(orderMatch[1]);
			if (!order) return json(route, { message: "not found" }, 404);
			const sub = orderMatch[2];
			if (!sub && method === "GET") return json(route, { data: order });
			if (sub === "/pay/manual" && method === "POST") {
				const body = req.postDataJSON() ?? {};
				state.payManualBodies.push(body);
				if (!req.headers()["idempotency-key"]) {
					return json(
						route,
						{ success: false, message: "Idempotency-Key header is required" },
						400,
					);
				}
				const parsed = payManualSchema.safeParse(body);
				if (!parsed.success) return validationError(route, parsed.error);
				if (order.status !== "open") {
					return json(
						route,
						{
							success: false,
							message: `Order cannot be paid in status '${order.status}'`,
						},
						400,
					);
				}
				const cashReceived = parsed.data.cashReceived ?? order.netTotal;
				if (cashReceived < order.netTotal) {
					return json(
						route,
						{ success: false, message: "Cash received is less than net total" },
						400,
					);
				}
				Object.assign(order, {
					status: "paid",
					paymentMethodId: parsed.data.paymentMethodId ?? 1,
					cashReceived,
					changeDue: cashReceived - order.netTotal,
				});
				return json(route, { success: true, data: order });
			}
			if (sub === "/pay/midtrans" && method === "POST") {
				state.midtransCalls.push(order.id);
				return json(route, {
					data: {
						actions: [
							{
								name: "generate-qr-code",
								url: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
							},
						],
					},
				});
			}
		}

		return json(route, { data: {} });
	});

	return state;
}
