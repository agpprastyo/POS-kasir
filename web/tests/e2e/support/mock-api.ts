import type { Page, Route } from "@playwright/test";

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

export const PAYMENT_METHODS = [
	{ id: 1, name: "Cash" },
	{ id: 2, name: "QRIS" },
	{ id: 3, name: "QRIS Static" },
];

// Worker API shape (`api/src/routes/products.ts`): flat camelCase rows.
const workerProduct = (p: (typeof PRODUCTS)[number]) => ({
	id: p.id,
	name: p.name,
	price: p.price,
	stock: p.stock,
	categoryId: null,
	imageUrl: null,
	deletedAt: null,
});

const TAX_RATE = 0.11;

type MockOrder = {
	id: string;
	status: "open" | "paid";
	gross_total: number;
	discount_amount: number;
	net_total: number;
	version: number;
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
	midtransCalls: string[];
};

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
	opts: { signedInAs?: Role; promotions?: unknown[]; orders?: unknown[] } = {},
): Promise<MockApi> {
	let session: Role | null = opts.signedInAs ?? null;
	const state: MockApi = {
		requests: [],
		forbidden: [],
		orders: new Map(),
		createOrderBodies: [],
		createOrderHeaders: [],
		payManualBodies: [],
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
			return json(route, { data: [] });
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
		if (path === "/categories") return json(route, { data: [] });
		if (path === "/products" && method === "GET") {
			return json(route, { data: PRODUCTS.map(workerProduct) });
		}
		const productId = path.match(/^\/products\/([^/]+)$/)?.[1];
		if (productId && method === "GET") {
			const found = PRODUCTS.find((p) => p.id === productId);
			if (!found) return json(route, { message: "Product not found" }, 404);
			return json(route, { data: { ...workerProduct(found), options: [] } });
		}

		if (path === "/orders" && method === "POST") {
			const body = req.postDataJSON() as {
				items: { product_id: string; quantity: number }[];
			};
			state.createOrderBodies.push(body);
			state.createOrderHeaders.push(req.headers());
			const gross = body.items.reduce(
				(sum, i) =>
					sum +
					(PRODUCTS.find((p) => p.id === i.product_id)?.price ?? 0) *
						i.quantity,
				0,
			);
			const order: MockOrder = {
				id: `o-${++orderSeq}`,
				status: "open",
				gross_total: gross,
				discount_amount: 0,
				net_total: gross + Math.floor(gross * TAX_RATE),
				version: 1,
			};
			state.orders.set(order.id, order);
			return json(route, { data: order }, 201);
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
				state.payManualBodies.push(req.postDataJSON());
				order.status = "paid";
				return json(route, { data: order });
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
