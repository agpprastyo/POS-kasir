import { builtinRolePermissions as BUILTIN } from "@lokakas/shared";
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
	{
		id: "p-1",
		name: "Kopi Susu",
		price: 15000,
		stock: 10,
		categories: [],
		barcode: "8991001",
		sku: "KOPI-01",
	},
	{ id: "p-2", name: "Teh Manis", price: 8000, stock: 10, categories: [] },
	{ id: "p-3", name: "Roti Bakar", price: 12000, stock: 0, categories: [] },
];

export const CATEGORIES = [
	{ id: 1, name: "Makanan", description: null as string | null },
	{ id: 2, name: "Minuman", description: "Kopi, teh, dan jus" },
];

// Rows seeded by `api/scripts/seed.sql` (`GET /payment-methods` returns the table rows).
export const PAYMENT_METHODS = [
	{ id: 1, name: "Tunai", type: "cash", isActive: true, sortOrder: 0 },
	{ id: 2, name: "QRIS", type: "qris", isActive: true, sortOrder: 1 },
	{
		id: 3,
		name: "Transfer Bank",
		type: "manual",
		isActive: true,
		sortOrder: 2,
	},
	{ id: 4, name: "Debit / EDC", type: "manual", isActive: true, sortOrder: 3 },
];

// Worker API shape (`api/src/routes/products.ts`): flat camelCase rows.
type MockProduct = Omit<
	(typeof PRODUCTS)[number],
	"categories" | "barcode" | "sku"
> & {
	categoryId?: number | null;
	costPrice?: number;
	barcode?: string | null;
	sku?: string | null;
};
const workerProduct = (p: MockProduct) => ({
	id: p.id,
	name: p.name,
	price: p.price,
	stock: p.stock,
	categoryId: p.categoryId ?? null,
	costPrice: p.costPrice ?? 0,
	imageUrl: null,
	barcode: p.barcode ?? null,
	sku: p.sku ?? null,
	deletedAt: null,
	// Shared `product` schema fields (contract-checked by mock-contract.spec).
	createdAt: "2026-12-11 01:00:00",
	updatedAt: "2026-12-11 01:00:00",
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
		// Offline outbox sync (#318): same optional fields as `shared/src/orders.ts`.
		clientCreatedAt: z.iso.datetime({ offset: true }).optional(),
		clientOrderId: z.string().min(1).max(100).optional(),
	})
	.strict();
const payManualSchema = z
	.object({
		paymentMethodId: z.number().int().positive().optional(),
		cashReceived: z.number().int().nonnegative().optional(),
	})
	.strict();
// Mirrors `applyPromotionSchema` in `api/src/routes/orders.ts`.
const applyPromotionSchema = z
	.object({ promotionId: z.string().min(1).nullable() })
	.strict();
const productCode = z
	.string()
	.trim()
	.max(64)
	.nullable()
	.transform((v) => v || null)
	.optional();
const productSchema = z
	.object({
		name: z.string().min(1),
		categoryId: z.number().int().optional(),
		price: z.number().int().nonnegative(),
		costPrice: z.number().nonnegative().default(0),
		stock: z.number().int().nonnegative().default(0),
		// Mirrors `productCode` in `shared/src/products.ts`: trimmed, max 64, empty means none.
		barcode: productCode,
		sku: productCode,
	})
	.strict();
const DUP = { barcode: "Barcode already exists", sku: "SKU already exists" };
// Mirrors `duplicateCode` in `api/src/routes/products.ts` (unique barcode/sku, trashed included).
const duplicateCode = (
	products: MockProduct[],
	body: { barcode?: string | null; sku?: string | null },
	selfId?: string,
) =>
	(["barcode", "sku"] as const).find((k) =>
		products.some((p) => p.id !== selfId && body[k] && p[k] === body[k]),
	);

// Mirrors `shiftStart` / `shiftEnd` in `shared/src/shifts.ts`; `.strict()` rejects snake_case like the Worker.
const shiftStartSchema = z
	.object({
		startingCash: z.number().int().nonnegative().default(0),
	})
	.strict();
const shiftEndSchema = z
	.object({
		endingCash: z.number().int().nonnegative().optional(),
		notes: z.string().optional(),
	})
	.strict();

// Mirrors `promotionCreate` / `promotionUpdate` in `shared/src/promotions.ts`.
const PERCENT_CAP = "Percentage discount must be at most 100";
const promoCreateFields = z.object({
	name: z.string().min(1),
	description: z.string().optional(),
	discountType: z.enum(["percentage", "fixed"]),
	discountValue: z.number().int().positive(),
	maxDiscountAmount: z.number().int().positive().optional(),
	minOrderAmount: z.number().int().nonnegative().default(0),
	isActive: z.boolean().default(true),
});
const promoSchema = promoCreateFields
	.strict()
	.refine((p) => p.discountType !== "percentage" || p.discountValue <= 100, {
		path: ["discountValue"],
		message: PERCENT_CAP,
	});
const promoUpdateSchema = z
	.object({
		name: z.string().min(1),
		description: z.string().optional(),
		discountType: z.enum(["percentage", "fixed"]),
		discountValue: z.number().int().positive(),
		maxDiscountAmount: z.number().int().positive().nullable(),
		minOrderAmount: z.number().int().nonnegative(),
		isActive: z.boolean(),
	})
	.partial()
	.strict()
	.refine((p) => Object.keys(p).length > 0, "At least one field is required");

// Mirrors the shared `order` schema fields the Worker returns.
type MockOrder = {
	id: string;
	orderNumber: string;
	userId: string | null;
	customerId: string | null;
	shiftId: string | null;
	status: "open" | "paid";
	type: string;
	grossTotal: number;
	discountAmount: number;
	netTotal: number;
	appliedPromotionId: string | null;
	paymentMethodId: number | null;
	cashReceived: number | null;
	changeDue: number | null;
	cancellationReasonId: number | null;
	cancellationNotes: string | null;
	clientCreatedAt: string | null;
	clientOrderId: string | null;
	createdAt: string;
	updatedAt: string;
	items: unknown[];
};

const RANK: Record<Role, number> = { cashier: 1, manager: 2, admin: 3 };

// Copied by hand from `requireRole()` in `api/src/routes/*`: [method, path pattern, min role].
const GUARDS: [RegExp, RegExp, Role][] = [
	// cashier-performance: any role (cashier gets only own row server-side)
	[/^.*$/, /^\/reports(?!\/cashier-performance$)(\/|$)/, "manager"],
	[/^(GET)$/, /^\/users(\/[^/]+)?$/, "manager"],
	[/^(POST|DELETE)$/, /^\/users(\/.*)?$/, "admin"],
	[/^POST$/, /^\/customers$/, "manager"],
	[/^PUT$/, /^\/customers\/[^/]+$/, "manager"],
	[/^(POST|PUT|DELETE)$/, /^\/cancellation-reasons(\/[^/]+)?$/, "admin"],
	[/^POST$/, /^\/categories$/, "manager"],
	[/^(GET|PUT|DELETE)$/, /^\/categories\/[^/]+$/, "manager"],
	[/^POST$/, /^\/products$/, "manager"],
	[/^PATCH$/, /^\/products\/[^/]+$/, "manager"],
	[/^GET$/, /^\/products\/[^/]+\/stock-history$/, "manager"],
	[/^POST$/, /^\/products\/[^/]+\/options$/, "manager"],
	[/^DELETE$/, /^\/products\/[^/]+$/, "admin"],
	[/^.*$/, /^\/products\/trash/, "admin"],
	[/^POST$/, /^\/promotions$/, "manager"],
	[/^(PUT|DELETE)$/, /^\/promotions\/[^/]+$/, "manager"],
	[/^(PUT|POST)$/, /^\/settings\/(branding|printer)/, "admin"],
	[/^GET$/, /^\/activity-logs(\/users)?$/, "admin"],
];

const optionSchema = z
	.object({
		name: z.string().min(1),
		additionalPrice: z.number().int().optional(),
	})
	.strict();

// Mirrors `reasonSchema` in `api/src/routes/cancellationReasons.ts`.
const reasonSchema = z.object({
	reason: z.string().trim().min(1).max(100),
	description: z.string().trim().max(200).nullish(),
	isActive: z.boolean().optional(),
});

type MockReason = {
	id: number;
	reason: string;
	description: string | null;
	isActive: boolean;
};

export type MockApi = {
	roles: {
		id: string;
		name: string;
		permissions: string[];
		isSystem: boolean;
	}[];
	roleBodies: { method: string; name: string; permissions: string[] }[];
	/** every cancellation-reason POST/PUT/DELETE that reached the handler */
	reasonCalls: { method: string; id?: number; body?: unknown }[];
	reasons: MockReason[];
	/** ids of reasons an order already uses: DELETE deactivates them instead of removing */
	usedReasonIds: Set<number>;
	/** `METHOD /path` of every `/api/v1` request that reached the mock. */
	requests: string[];
	/** Requests answered 403 because the signed-in role is below the guard. */
	forbidden: string[];
	optionBodies: unknown[];
	/** every `POST /orders` that reached the handler, including idempotent replays */
	createOrderCalls: number;
	/** `POST /api/auth/sign-out` requests that reached the server */
	signOutCalls: number;
	orders: Map<string, MockOrder>;
	createOrderBodies: unknown[];
	/** query string of every `GET /customers` */
	customerQueries: Record<string, string>[];
	/** rows created by `POST /customers` */
	customerPosts: { id: string; name: string }[];
	createOrderHeaders: Record<string, string>[];
	payManualBodies: unknown[];
	applyPromotionBodies: unknown[];
	productBodies: { method: string; body: unknown }[];
	categoryBodies: { method: string; body: unknown }[];
	productDeletes: string[];
	productRestores: string[];
	/** soft-deleted products shown in the Sampah tab */
	trash: MockProduct[];
	products: MockProduct[];
	promotionBodies: unknown[];
	/** `PUT /promotions/:id` bodies as received */
	promotionPuts: { id: string; body: unknown }[];
	promotions: { id: string }[];
	midtransCalls: string[];
	/** `POST /shifts/start|end` bodies as received (even the rejected ones) */
	shiftCalls: { path: string; body: unknown }[];
};

// Mirrors `customerCreate` in shared/src/customers.ts.
const customerSchema = z.object({
	name: z.string().min(1),
	phone: z.string().optional(),
	email: z.email().optional(),
	address: z.string().optional(),
});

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

/** Report endpoints whose `data` is an array in the Worker. */
const REPORT_LISTS = new Set([
	"/reports/sales",
	"/reports/payment-methods",
	"/reports/cashier-performance",
	"/reports/cancellations",
	"/reports/promotions",
	"/reports/low-stock",
	"/reports/shift-summary",
]);

/**
 * Stubs the Better Auth (`/api/auth/*`) and POS (`/api/v1/*`) backends so the
 * E2E suite runs against the built SPA only, without a live API.
 */
export async function mockApi(
	page: Page,
	opts: {
		signedInAs?: Role;
		/** Session user as `/get-session` returns it (role name + permissions); API guards still follow `signedInAs`. */
		sessionUser?: { role: string; permissions?: string[] };
		promotions?: unknown[];
		orders?: unknown[];
		customers?: unknown[];
		/** Worker `activity_logs` rows (+ `userName`) */
		activityLogs?: unknown[];
		/** Worker `users` rows */
		users?: unknown[];
		/** `/reports/*` path -> `data` payload (default: `[]` for list endpoints, `{}` otherwise) */
		reports?: Record<string, unknown>;
		/** product id -> Worker option rows (`additionalPrice`, ...) */
		options?: Record<string, unknown[]>;
		/** product id -> Worker `stock_history` rows (newest first) */
		stockHistory?: Record<string, unknown[]>;
		/** stock the API sees, when it differs from the list the page loaded (race with another till) */
		apiStock?: Record<string, number>;
		/** the first create-order is applied, then its answer is lost (network drop) */
		loseFirstOrderAnswer?: boolean;
		/** no open shift on load (default: one is open) */
		shiftClosed?: boolean;
		/** milliseconds to hold `POST /orders` and `pay/manual`, to make double clicks race */
		delayMs?: number;
	} = {},
): Promise<MockApi> {
	let session: Role | null = opts.signedInAs ?? null;
	const history: Record<string, unknown[]> = Object.fromEntries(
		Object.entries(opts.stockHistory ?? {}).map(([k, v]) => [k, [...v]]),
	);
	const state: MockApi = {
		roles: [
			{
				id: "role-super-admin",
				name: "super_admin",
				permissions: [],
				isSystem: true,
			},
			{ id: "role-cashier", name: "cashier", permissions: [], isSystem: true },
		],
		roleBodies: [],
		reasonCalls: [],
		reasons: [
			{ id: 1, reason: "Salah pesan", description: null, isActive: true },
			{
				id: 2,
				reason: "Pelanggan batal",
				description: "Pelanggan berubah pikiran",
				isActive: true,
			},
			{ id: 3, reason: "Stok habis", description: null, isActive: false },
		],
		usedReasonIds: new Set([2]),
		requests: [],
		forbidden: [],
		orders: new Map(),
		optionBodies: [],
		createOrderCalls: 0,
		signOutCalls: 0,
		createOrderBodies: [],
		customerQueries: [],
		customerPosts: [],
		createOrderHeaders: [],
		payManualBodies: [],
		applyPromotionBodies: [],
		productBodies: [],
		categoryBodies: [],
		productDeletes: [],
		productRestores: [],
		trash: [{ id: "p-9", name: "Es Lilin", price: 3000, stock: 4 }],
		products: PRODUCTS.map((p) => ({ ...p })),
		promotionBodies: [],
		promotionPuts: [],
		// copy each row: PUT mutates it, and specs share one PROMO constant per worker
		promotions: ((opts.promotions ?? []) as { id: string }[]).map((p) => ({
			...p,
		})),
		midtransCalls: [],
		shiftCalls: [],
	};
	const newShift = (startingCash: number) => ({
		id: "s-1",
		userId: "u-cashier",
		startTime: "2026-12-11 01:00:00",
		endTime: null,
		startingCash,
		endingCash: null,
		expectedCash: null,
		status: "open",
		notes: null,
		createdAt: "2026-12-11 01:00:00",
		updatedAt: "2026-12-11 01:00:00",
	});
	let shift: ReturnType<typeof newShift> | null = opts.shiftClosed
		? null
		: newShift(0);
	let orderSeq = 0;
	// Mirrors `requireIdempotency`: a 2xx response is replayed for the same method, path and key.
	const idem = new Map<string, { status: number; body: unknown }>();
	const options = new Map<string, unknown[]>(
		Object.entries(opts.options ?? {}),
	);
	const wait = () =>
		opts.delayMs ? new Promise((r) => setTimeout(r, opts.delayMs)) : null;

	await page.route("**/api/auth/**", async (route) => {
		const req = route.request();
		const path = new URL(req.url()).pathname.replace(/^.*\/api\/auth/, "");

		if (path === "/get-session") {
			if (!session) return json(route, null);
			const u = USERS[session];
			return json(route, {
				user: {
					id: `u-${u.role}`,
					email: u.email,
					name: u.name,
					role: u.role,
					...opts.sessionUser,
				},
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
			state.signOutCalls++;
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

		if (path === "/shifts/current") return json(route, { data: shift });
		if (method === "POST" && path === "/shifts/start") {
			const body = req.postDataJSON();
			state.shiftCalls.push({ path, body });
			const parsed = shiftStartSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			if (shift) return json(route, { message: "already open" }, 400);
			shift = newShift(parsed.data.startingCash);
			return json(route, { data: shift }, 201);
		}
		if (method === "POST" && path === "/shifts/end") {
			const body = req.postDataJSON();
			state.shiftCalls.push({ path, body });
			const parsed = shiftEndSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			if (!shift) return json(route, { message: "No open shift" }, 404);
			const closed = {
				...shift,
				status: "closed",
				endingCash: parsed.data.endingCash ?? shift.startingCash,
				expectedCash: shift.startingCash,
			};
			shift = null;
			return json(route, { data: closed });
		}
		if (path === "/payment-methods")
			return json(route, { data: PAYMENT_METHODS });
		if (path === "/customers" && method === "POST") {
			const parsed = customerSchema.safeParse(req.postDataJSON());
			if (!parsed.success) return validationError(route, parsed.error);
			const row = {
				id: `c-new-${state.customerPosts.length + 1}`,
				phone: null,
				email: null,
				address: null,
				points: 0,
				createdAt: "2026-01-01T00:00:00Z",
				updatedAt: "2026-01-01T00:00:00Z",
				...parsed.data,
			};
			state.customerPosts.push(row);
			opts.customers = [row, ...(opts.customers ?? [])];
			return json(route, { data: row }, 201);
		}
		if (path === "/customers") {
			// Mirrors GET /customers (#572): `q` >= 2 chars filters name/phone, `limit` caps, no params = all.
			const sp = new URL(req.url()).searchParams;
			state.customerQueries.push(Object.fromEntries(sp));
			const q = (sp.get("q") ?? "").trim().toLowerCase();
			const limit = Math.min(Number(sp.get("limit") ?? 0) || 1e9, 100);
			let rows = (opts.customers ?? []) as Record<string, string | null>[];
			if (q.length >= 2)
				rows = rows.filter((c) =>
					`${c.name} ${c.phone ?? ""}`.toLowerCase().includes(q),
				);
			return json(route, { data: rows.slice(0, limit) });
		}
		if (method === "GET" && path.startsWith("/customers/")) {
			const row = ((opts.customers ?? []) as { id: string }[]).find(
				(c) => `/customers/${c.id}` === path,
			);
			return row
				? json(route, { data: row })
				: json(route, { message: "Customer not found" }, 404);
		}
		if (path === "/activity-logs/users") {
			// Mirrors the Worker: id, name, email only; `q` matches name or email; default limit 20.
			const q = (new URL(req.url()).searchParams.get("q") ?? "").toLowerCase();
			const rows = ((opts.users ?? []) as Record<string, string>[])
				.filter(
					(u) =>
						u.name.toLowerCase().includes(q) ||
						u.email.toLowerCase().includes(q),
				)
				.slice(0, 20)
				.map(({ id, name, email }) => ({ id, name, email }));
			return json(route, { data: rows });
		}
		if (path === "/activity-logs") {
			// Mirrors the Worker: rows are newest first; no page/limit = newest 100; bad params = 400.
			const q = Object.fromEntries(new URL(req.url()).searchParams);
			const n = (v?: string) => (v === undefined ? undefined : Number(v));
			const [pg, lim] = [n(q.page), n(q.limit)];
			const bad =
				(q.search?.trim().length ?? 0) > 100 ||
				(pg !== undefined && !(Number.isInteger(pg) && pg >= 1)) ||
				(lim !== undefined &&
					!(Number.isInteger(lim) && lim >= 1 && lim <= 100));
			if (bad)
				return json(
					route,
					{ success: false, message: "Validation error" },
					400,
				);
			const page = pg ?? 1;
			const limit = lim ?? (pg === undefined ? 100 : 20);
			const rows = (
				(opts.activityLogs ?? []) as Record<string, string>[]
			).filter(
				(l) =>
					(!q.actionType || l.actionType === q.actionType) &&
					(!q.entityType || l.entityType === q.entityType) &&
					(!q.userId || l.userId === q.userId) &&
					(!q.search ||
						[
							l.userName,
							l.actionType,
							l.entityType,
							l.entityId,
							l.details,
						].some((v) => v?.toLowerCase().includes(q.search.toLowerCase()))) &&
					(!q.from || l.createdAt.slice(0, 10) >= q.from) &&
					(!q.to || l.createdAt.slice(0, 10) <= q.to),
			);
			return json(route, {
				data: rows.slice((page - 1) * limit, page * limit),
				total: rows.length,
				page,
				limit,
			});
		}
		if (path === "/me") {
			const u = USERS[session];
			const s = opts.sessionUser;
			return json(route, {
				data: {
					id: `u-${u.role}`,
					name: u.name,
					email: u.email,
					role: s?.role ?? u.role,
					roleId: `role-${s?.role ?? u.role}`,
					permissions: s?.permissions ?? BUILTIN[u.role],
					isSuperAdmin: (s?.role ?? u.role) === "super_admin",
				},
			});
		}
		if (path === "/roles/permissions") return json(route, { data: [] });
		if (path.startsWith("/roles")) {
			const id = path.split("/")[2];
			if (method === "GET") return json(route, { data: state.roles });
			if (method === "DELETE") {
				state.roles = state.roles.filter((r) => r.id !== id);
				return json(route, { success: true, data: null });
			}
			const body = req.postDataJSON() as {
				name: string;
				permissions: string[];
			};
			state.roleBodies.push({ method, ...body });
			if (method === "POST") {
				const row = {
					id: `role-${state.roles.length + 1}`,
					isSystem: false,
					...body,
				};
				state.roles.push(row);
				return json(route, { success: true, data: row }, 201);
			}
			state.roles = state.roles.map((r) =>
				r.id === id ? { ...r, ...body } : r,
			);
			return json(route, {
				success: true,
				data: state.roles.find((r) => r.id === id),
			});
		}
		if (path === "/users" && method === "GET") {
			return json(route, { data: opts.users ?? [] });
		}
		// Mirrors `dateRangeSchema`: camelCase `startDate`/`endDate` are required (#202).
		if (path.startsWith("/reports/") && path !== "/reports/low-stock") {
			const q = new URL(req.url()).searchParams;
			if (!q.get("startDate") || !q.get("endDate")) {
				return json(
					route,
					{ success: false, message: "Invalid date range" },
					400,
				);
			}
		}
		if (path.startsWith("/reports/") && opts.reports?.[path]) {
			return json(route, { data: opts.reports[path] });
		}
		if (REPORT_LISTS.has(path)) return json(route, { data: [] });
		if (path.startsWith("/cancellation-reasons")) {
			const dup = (name: string, except?: number) =>
				state.reasons.some(
					(r) =>
						r.id !== except && r.reason.toLowerCase() === name.toLowerCase(),
				);
			const rid = Number(path.split("/")[2]) || undefined;
			if (method === "GET") {
				const all = new URL(req.url()).searchParams.get("all") === "1";
				if (all && session !== "admin") {
					state.forbidden.push(`${method} ${path}?all=1`);
					return json(
						route,
						{ message: "Forbidden: requires admin role" },
						403,
					);
				}
				return json(route, {
					data: state.reasons.filter((r) => all || r.isActive),
				});
			}
			if (method === "DELETE") {
				state.reasonCalls.push({ method, id: rid });
				const found = state.reasons.find((r) => r.id === rid);
				if (!found) return json(route, { message: "not found" }, 404);
				const mode = state.usedReasonIds.has(found.id) ? "soft" : "hard";
				if (mode === "soft") found.isActive = false;
				else state.reasons = state.reasons.filter((r) => r !== found);
				return json(route, { data: { id: found.id, mode } });
			}
			const body = req.postDataJSON();
			state.reasonCalls.push({ method, id: rid, body });
			const parsed = reasonSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			if (dup(parsed.data.reason, rid)) {
				return json(
					route,
					{ success: false, message: "Cancellation reason already exists" },
					409,
				);
			}
			if (method === "POST") {
				const row = {
					id: Math.max(...state.reasons.map((r) => r.id)) + 1,
					reason: parsed.data.reason,
					description: parsed.data.description || null,
					isActive: parsed.data.isActive ?? true,
				};
				state.reasons.push(row);
				return json(route, { data: row }, 201);
			}
			const found = state.reasons.find((r) => r.id === rid);
			if (!found) return json(route, { message: "not found" }, 404);
			Object.assign(found, {
				reason: parsed.data.reason,
				description:
					parsed.data.description === undefined
						? found.description
						: parsed.data.description || null,
				isActive: parsed.data.isActive ?? found.isActive,
			});
			return json(route, { data: found });
		}
		if (path === "/promotions" && method === "GET") {
			return json(route, { data: state.promotions });
		}
		if (path === "/promotions" && method === "POST") {
			const body = req.postDataJSON();
			state.promotionBodies.push(body);
			const parsed = promoSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const promo = {
				id: `pr-${state.promotions.length + 1}`,
				...parsed.data,
				startDate: null,
				endDate: null,
				deletedAt: null,
			};
			state.promotions.push(promo);
			return json(route, { success: true, data: promo }, 201);
		}
		const promoId = path.match(/^\/promotions\/([^/]+)$/)?.[1];
		if (promoId && method === "PUT") {
			const body = req.postDataJSON();
			state.promotionPuts.push({ id: promoId, body });
			const parsed = promoUpdateSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const promo = state.promotions.find((p) => p.id === promoId) as
				| Record<string, unknown>
				| undefined;
			if (!promo || promo.deletedAt) {
				return json(
					route,
					{ success: false, message: "Promotion not found" },
					404,
				);
			}
			const type = parsed.data.discountType ?? promo.discountType;
			const value =
				parsed.data.discountValue ?? (promo.discountValue as number);
			if (type === "percentage" && value > 100) {
				return json(
					route,
					{
						success: false,
						message: "Validation error",
						details: {
							formErrors: [],
							fieldErrors: { discountValue: [PERCENT_CAP] },
						},
					},
					400,
				);
			}
			Object.assign(promo, parsed.data);
			return json(route, { success: true, data: promo });
		}
		if (promoId && method === "DELETE") {
			state.promotions = state.promotions.filter((p) => p.id !== promoId);
			return json(route, { success: true, data: null });
		}
		// No other promotion route exists in the Worker (no GET/PATCH by id, no restore).
		if (path.startsWith("/promotions")) {
			return json(route, { message: "Not Found" }, 404);
		}
		if (path === "/settings/branding") {
			return json(route, { data: { app_name: "LokaKas" } });
		}
		if (path === "/settings/printer") {
			return json(route, { data: { auto_print: false } });
		}
		if (path === "/categories" && method === "POST") {
			state.categoryBodies.push({ method, body: req.postDataJSON() });
			return json(route, { data: { id: 3, ...req.postDataJSON() } }, 201);
		}
		if (/^\/categories\/\d+$/.test(path) && method === "PUT") {
			state.categoryBodies.push({ method, body: req.postDataJSON() });
			return json(route, {
				data: { id: Number(path.slice(12)), ...req.postDataJSON() },
			});
		}
		if (/^\/categories\/\d+$/.test(path) && method === "DELETE") {
			state.categoryBodies.push({ method, body: null });
			return json(route, { data: null });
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
			const dup = duplicateCode(state.products, parsed.data);
			if (dup) return json(route, { success: false, message: DUP[dup] }, 409);
			const product = { id: `p-${state.products.length + 1}`, ...parsed.data };
			state.products.push(product);
			return json(route, { success: true, data: workerProduct(product) }, 201);
		}
		if (path === "/products/trash" && method === "GET") {
			return json(route, { data: state.trash.map(workerProduct) });
		}
		const restoreId = path.match(/^\/products\/trash\/([^/]+)\/restore$/)?.[1];
		if (restoreId && method === "POST") {
			state.productRestores.push(restoreId);
			const [found] = state.trash.splice(
				state.trash.findIndex((p) => p.id === restoreId),
				1,
			);
			if (found) state.products.push(found);
			return json(route, { success: true, data: null });
		}
		const productId = path.match(/^\/products\/([^/]+)$/)?.[1];
		if (productId && method === "GET") {
			const found = state.products.find((p) => p.id === productId);
			if (!found) return json(route, { message: "Product not found" }, 404);
			return json(route, {
				data: {
					...workerProduct(found),
					options: options.get(found.id) ?? [],
				},
			});
		}
		const optionsOf = path.match(/^\/products\/([^/]+)\/options$/)?.[1];
		if (optionsOf && method === "POST") {
			const body = req.postDataJSON();
			state.optionBodies.push(body);
			// The Worker reads this body untyped and strips unknown keys; stay strict so a wrong key fails.
			const parsed = optionSchema.strict().safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const option = {
				id: `opt-${(options.get(optionsOf)?.length ?? 0) + 1}`,
				productId: optionsOf,
				name: parsed.data.name,
				additionalPrice: parsed.data.additionalPrice ?? 0,
			};
			options.set(optionsOf, [...(options.get(optionsOf) ?? []), option]);
			return json(route, { success: true, data: option }, 201);
		}
		if (productId && method === "DELETE") {
			state.productDeletes.push(productId);
			state.products = state.products.filter((p) => p.id !== productId);
			return json(route, { success: true, data: null });
		}
		const historyOf = path.match(/^\/products\/([^/]+)\/stock-history$/)?.[1];
		if (historyOf && method === "GET") {
			return json(route, { data: history[historyOf] ?? [] });
		}
		if (productId && method === "PATCH") {
			const body = req.postDataJSON();
			state.productBodies.push({ method, body });
			const parsed = productSchema.partial().safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			const found = state.products.find((p) => p.id === productId);
			if (!found) return json(route, { message: "Product not found" }, 404);
			const dup = duplicateCode(state.products, parsed.data, productId);
			if (dup) return json(route, { success: false, message: DUP[dup] }, 409);
			const previous = found.stock;
			Object.assign(found, parsed.data);
			if (parsed.data.stock !== undefined && parsed.data.stock !== previous) {
				// Worker writes one `Manual adjustment` row per changed stock edit (newest first).
				const rows = history[productId] ?? [];
				history[productId] = rows;
				rows.unshift({
					id: `h-${Date.now()}-${rows.length}`,
					productId,
					userId: `u-${session}`,
					changeAmount: parsed.data.stock - previous,
					previousStock: previous,
					newStock: parsed.data.stock,
					reason: "Manual adjustment",
					createdAt: "2026-12-11 12:00:00",
				});
			}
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
			state.createOrderCalls++;
			await wait();
			const replay = idem.get(
				`POST:/orders:${req.headers()["idempotency-key"]}`,
			);
			if (replay) return json(route, replay.body, replay.status);
			const parsed = createOrderSchema.safeParse(body);
			if (!parsed.success) return validationError(route, parsed.error);
			if (
				parsed.data.customerId &&
				!((opts.customers ?? []) as { id: string }[]).some(
					(c) => c.id === parsed.data.customerId,
				)
			) {
				return json(
					route,
					{
						success: false,
						message: `Customer ${parsed.data.customerId} not found`,
					},
					404,
				);
			}
			const known = parsed.data.clientOrderId
				? [...state.orders.values()].find(
						(o) => o.clientOrderId === parsed.data.clientOrderId,
					)
				: undefined;
			if (known) return json(route, { success: true, data: known }, 200);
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
				const picked = (options.get(product.id) ?? []) as {
					id: string;
					additionalPrice: number;
				}[];
				const extra = (i.optionIds ?? []).reduce(
					(sum, id) =>
						sum + (picked.find((o) => o.id === id)?.additionalPrice ?? 0),
					0,
				);
				const available = opts.apiStock?.[product.id] ?? product.stock;
				if (available < i.quantity) {
					return json(
						route,
						{
							success: false,
							message: `Insufficient stock for ${product.name}`,
						},
						409,
					);
				}
				gross += (product.price + extra) * i.quantity;
				items.push({
					id: `oi-${items.length + 1}`,
					orderId: `o-${orderSeq + 1}`,
					productId: product.id,
					productName: product.name,
					quantity: i.quantity,
					priceAtSale: product.price + extra,
					costPriceAtSale: product.costPrice ?? 0,
					subtotal: (product.price + extra) * i.quantity,
					discountAmount: 0,
					netSubtotal: (product.price + extra) * i.quantity,
				});
			}
			const order: MockOrder = {
				id: `o-${++orderSeq}`,
				orderNumber: `ORD-${orderSeq}`,
				userId: `u-${session}`,
				customerId: parsed.data.customerId ?? null,
				shiftId: shift?.id ?? null,
				status: "open",
				type: parsed.data.type,
				grossTotal: gross,
				discountAmount: 0,
				// Worker has no tax: netTotal = grossTotal - discountAmount.
				netTotal: gross,
				appliedPromotionId: null,
				paymentMethodId: null,
				cashReceived: null,
				changeDue: null,
				cancellationReasonId: null,
				cancellationNotes: null,
				clientCreatedAt: parsed.data.clientCreatedAt ?? null,
				clientOrderId: parsed.data.clientOrderId ?? null,
				createdAt: "2026-12-11 01:00:00",
				updatedAt: "2026-12-11 01:00:00",
				items,
			};
			state.orders.set(order.id, order);
			for (const i of parsed.data.items) {
				const product = state.products.find((p) => p.id === i.productId);
				if (product) product.stock -= i.quantity;
			}
			const response = { success: true, data: order };
			idem.set(`POST:/orders:${req.headers()["idempotency-key"]}`, {
				status: 201,
				body: response,
			});
			if (opts.loseFirstOrderAnswer && state.createOrderCalls === 1)
				return route.abort("internetdisconnected");
			return json(route, response, 201);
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
				await wait();
				const idemKey = `POST:/orders/${order.id}/pay/manual:${req.headers()["idempotency-key"]}`;
				const replay = idem.get(idemKey);
				if (replay) return json(route, replay.body, replay.status);
				const parsed = payManualSchema.safeParse(body);
				if (!parsed.success) return validationError(route, parsed.error);
				if (
					!PAYMENT_METHODS.some(
						(m) => m.id === (parsed.data.paymentMethodId ?? 1),
					)
				) {
					return json(
						route,
						{ success: false, message: "Payment method not found" },
						400,
					);
				}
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
				const response = { success: true, data: { ...order } };
				idem.set(idemKey, { status: 200, body: response });
				return json(route, response);
			}
			if (sub === "/apply-promotion" && method === "POST") {
				const body = req.postDataJSON();
				state.applyPromotionBodies.push(body);
				await wait();
				const parsed = applyPromotionSchema.safeParse(body);
				if (!parsed.success) return validationError(route, parsed.error);
				if (order.status !== "open") {
					return json(
						route,
						{
							success: false,
							message: `Promotion cannot be changed in status '${order.status}'`,
						},
						400,
					);
				}
				const { promotionId } = parsed.data;
				let discount = 0;
				if (promotionId !== null) {
					const promo = state.promotions.find((p) => p.id === promotionId) as
						| {
								isActive: boolean;
								deletedAt?: string | null;
								discountType: "percentage" | "fixed";
								discountValue: number;
								maxDiscountAmount?: number;
								minOrderAmount?: number;
						  }
						| undefined;
					if (!promo || promo.deletedAt) {
						return json(
							route,
							{ success: false, message: "Promotion not found" },
							404,
						);
					}
					if (!promo.isActive) {
						return json(
							route,
							{ success: false, message: "Promotion is not active" },
							400,
						);
					}
					const min = promo.minOrderAmount ?? 0;
					if (order.grossTotal < min) {
						return json(
							route,
							{
								success: false,
								message: `Order total is below the promotion minimum of ${min}`,
							},
							400,
						);
					}
					// Same rule as `computeDiscount`: percentage rounds down, capped by max, never above gross.
					discount =
						promo.discountType === "percentage"
							? Math.floor((order.grossTotal * promo.discountValue) / 100)
							: promo.discountValue;
					if (promo.maxDiscountAmount) {
						discount = Math.min(discount, promo.maxDiscountAmount);
					}
					discount = Math.min(discount, order.grossTotal);
				}
				Object.assign(order, {
					appliedPromotionId: promotionId,
					discountAmount: discount,
					netTotal: order.grossTotal - discount,
				});
				return json(route, { success: true, data: { ...order } });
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
