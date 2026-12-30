/// <reference types="@cloudflare/vitest-pool-workers" />
import {
	applyD1Migrations,
	createExecutionContext,
	env,
	waitOnExecutionContext,
} from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { seedProduct, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const API = `${BASE}/api/v1`;
const ORIGIN = "http://localhost:5173";

// Requests go through worker.fetch with our own ExecutionContext, so `settle()`
// awaits every pending ctx.waitUntil() (activity inserts) instead of sleeping.
const pending: ExecutionContext[] = [];
const fetchApp = (url: string, init?: RequestInit) => {
	const ctx = createExecutionContext();
	pending.push(ctx);
	return worker.fetch(new Request(url, init), env as TestEnv, ctx);
};
const settle = async () => {
	await Promise.all(pending.splice(0).map(waitOnExecutionContext));
};

beforeAll(async () => {
	await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
});

const signInRaw = (email: string, password: string, ip?: string) =>
	fetchApp(`${BASE}/api/auth/sign-in/email`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: ORIGIN,
			...(ip ? { "CF-Connecting-IP": ip } : {}),
		},
		body: JSON.stringify({ email, password }),
	});

async function signIn(id: string) {
	const res = await signInRaw(`${id}@example.com`, "password123");
	expect(res.status).toBe(200);
	return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

const call = (
	method: string,
	path: string,
	cookie: string,
	body?: unknown,
	extra: Record<string, string> = {},
) =>
	fetchApp(`${API}${path}`, {
		method,
		headers: {
			Cookie: cookie,
			Origin: ORIGIN,
			"Content-Type": "application/json",
			...extra,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});

type Row = {
	id: string;
	user_id: string | null;
	action_type: string;
	entity_type: string;
	entity_id: string;
	details: string | null;
};
const rows = async (where: string, ...args: unknown[]) =>
	(
		await db()
			.prepare(`SELECT * FROM activity_logs WHERE ${where}`)
			.bind(...args)
			.all<Row>()
	).results;

// Inserts run in waitUntil after the response: settle() awaits them, then read.
async function logRows(entityId: string, action?: string) {
	await settle();
	return rows(
		action
			? "entity_id = ? AND action_type = ?"
			: "entity_id = ? AND action_type != 'LOGIN_SUCCESS'",
		...(action ? [entityId, action] : [entityId]),
	);
}
const noRow = logRows;

const png = () =>
	new File([new Uint8Array([137, 80, 78, 71])], "x.png", { type: "image/png" });
const form = (name: string) => {
	const f = new FormData();
	f.set(name, png());
	return f;
};

describe("activity log coverage", () => {
	let admin = "";
	let mgr = "";
	let cashier = "";
	const order = (id: string, status: string, net = 10000) =>
		db()
			.prepare(
				"INSERT INTO orders (id, order_number, status, net_total) VALUES (?, ?, ?, ?)",
			)
			.bind(id, `N-${id}`, status, net)
			.run();

	beforeAll(async () => {
		await db()
			.prepare("INSERT INTO payment_methods (id, name) VALUES (1, 'Tunai')")
			.run();
		await seedUser("al-admin", "admin", { name: "al-admin" });
		await seedUser("al-mgr", "manager", { name: "al-mgr" });
		await seedUser("al-cash", "cashier", { name: "al-cash" });
		admin = await signIn("al-admin");
		mgr = await signIn("al-mgr");
		cashier = await signIn("al-cash");
	});

	it("order update-status writes one row, refund too; no row for a missing id or a bad transition", async () => {
		await order("o-us", "open");
		expect(
			(
				await call("POST", "/orders/o-us/update-status", cashier, {
					status: "ready",
				})
			).status,
		).toBe(200);
		const r = await logRows("o-us");
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({ action_type: "UPDATE", entity_type: "ORDER" });
		expect(JSON.parse(r[0]?.details ?? "")).toMatchObject({
			from: "open",
			to: "ready",
		});

		await order("o-rf", "paid");
		expect(
			(
				await call("POST", "/orders/o-rf/update-status", mgr, {
					status: "refunded",
				})
			).status,
		).toBe(200);
		const rf = await logRows("o-rf");
		expect(rf).toHaveLength(1);
		expect(JSON.parse(rf[0]?.details ?? "")).toMatchObject({ to: "refunded" });

		// negatives: missing id, invalid transition, cashier refund
		expect(
			(
				await call("POST", "/orders/o-none/update-status", mgr, {
					status: "ready",
				})
			).status,
		).toBe(404);
		expect(await noRow("o-none")).toHaveLength(0);
		expect(
			(
				await call("POST", "/orders/o-us/update-status", mgr, {
					status: "open",
				})
			).status,
		).toBe(400);
		await order("o-rf2", "paid");
		expect(
			(
				await call("POST", "/orders/o-rf2/update-status", cashier, {
					status: "refunded",
				})
			).status,
		).toBe(403);
		expect(await noRow("o-rf2")).toHaveLength(0);
		expect(await logRows("o-us")).toHaveLength(1);
	});

	it("Midtrans webhook writes one PROCESS_PAYMENT row; a repeated notification writes none", async () => {
		await order("o-mt", "open", 25000);
		const notify = async (gross: string) => {
			const sigSrc = `N-o-mt200${gross}test-midtrans-key`;
			const sig = [
				...new Uint8Array(
					await crypto.subtle.digest(
						"SHA-512",
						new TextEncoder().encode(sigSrc),
					),
				),
			]
				.map((b) => b.toString(16).padStart(2, "0"))
				.join("");
			return fetchApp(`${API}/orders/midtrans-notification`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					order_id: "N-o-mt",
					status_code: "200",
					gross_amount: gross,
					signature_key: sig,
					transaction_status: "settlement",
				}),
			});
		};
		expect((await notify("25000.00")).status).toBe(200);
		const r = await logRows("o-mt");
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({
			action_type: "PROCESS_PAYMENT",
			entity_type: "ORDER",
			user_id: null,
		});
		expect((await notify("25000.00")).status).toBe(200);
		expect(await noRow("o-mt")).toHaveLength(1);
	});

	it("POST /pay/midtrans writes one row on a Snap token; none when Midtrans fails", async () => {
		await order("o-snap", "open", 12000);
		const real = globalThis.fetch;
		let snapOk = true;
		const spy = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation((input, init) => {
				if (String(input).includes("midtrans.com")) {
					return Promise.resolve(
						snapOk
							? Response.json({ token: "t", redirect_url: "https://x" })
							: new Response("no", { status: 500 }),
					);
				}
				return real(input, init);
			});
		try {
			snapOk = false;
			expect(
				(await call("POST", "/orders/o-snap/pay/midtrans", cashier, {})).status,
			).toBe(502);
			expect(await noRow("o-snap")).toHaveLength(0);
			snapOk = true;
			expect(
				(await call("POST", "/orders/o-snap/pay/midtrans", cashier, {})).status,
			).toBe(200);
			const r = await logRows("o-snap");
			expect(r).toHaveLength(1);
			expect(r[0]).toMatchObject({ action_type: "PROCESS_PAYMENT" });
			expect(await noRow("o-none-snap")).toHaveLength(0);
			expect(
				(await call("POST", "/orders/o-none-snap/pay/midtrans", cashier, {}))
					.status,
			).toBe(404);
			expect(await noRow("o-none-snap")).toHaveLength(0);
		} finally {
			spy.mockRestore();
		}
	});

	it("product restore and image upload write one row each; none for a missing id", async () => {
		await seedProduct("p-rs", {
			name: "Gone",
			price: 100,
			costPrice: 50,
			stock: 1,
			deleted: true,
		});
		expect(
			(await call("POST", "/products/trash/p-rs/restore", admin)).status,
		).toBe(200);
		const r = await logRows("p-rs");
		expect(r).toHaveLength(1);
		expect(JSON.parse(r[0]?.details ?? "")).toMatchObject({ restored: true });

		expect(
			(await call("POST", "/products/trash/p-none/restore", admin)).status,
		).toBe(404);
		expect(await noRow("p-none")).toHaveLength(0);

		const up = await fetchApp(`${API}/products/p-rs/image`, {
			method: "POST",
			headers: { Cookie: mgr, Origin: ORIGIN },
			body: form("image"),
		});
		expect(up.status).toBe(200);
		await settle();
		expect(await rows("entity_id = 'p-rs'")).toHaveLength(2);
		const missing = await fetchApp(`${API}/products/p-none/image`, {
			method: "POST",
			headers: { Cookie: mgr, Origin: ORIGIN },
			body: form("image"),
		});
		expect(missing.status).toBe(404);
		expect(await noRow("p-none")).toHaveLength(0);
	});

	it("logo upload writes one SETTINGS row; a bad file writes none", async () => {
		const up = await fetchApp(`${API}/settings/branding/logo`, {
			method: "POST",
			headers: { Cookie: admin, Origin: ORIGIN },
			body: form("logo"),
		});
		expect(up.status).toBe(200);
		const r = await logRows("logo");
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({
			action_type: "UPDATE",
			entity_type: "SETTINGS",
		});
		const bad = await fetchApp(`${API}/settings/branding/logo`, {
			method: "POST",
			headers: { Cookie: admin, Origin: ORIGIN },
			body: new FormData(),
		});
		expect(bad.status).toBe(400);
		expect(await noRow("logo")).toHaveLength(1);
		expect(JSON.parse(r[0]?.details ?? "")).toEqual({ logo: "uploaded" });
	});

	it("LOG-P13 LOG-N10 branding and printer log changed keys only", async () => {
		const put = (path: string, body: unknown) =>
			call("PUT", `/settings/${path}`, admin, body);
		const details = async (id: string) =>
			(await logRows(id, "UPDATE")).map((r) => JSON.parse(r.details ?? ""));
		const secret = "https://cdn.example/secret-logo.png";

		expect(
			(await put("branding", { app_name: "A", app_logo: secret })).status,
		).toBe(200);
		expect(await details("branding")).toEqual([
			{ fields: ["app_name", "app_logo"], logo: "set" },
		]);
		// same payload: nothing changed, no new row
		expect(
			(await put("branding", { app_name: "A", app_logo: secret })).status,
		).toBe(200);
		expect(await noRow("branding", "UPDATE")).toHaveLength(1);
		// logo removed
		expect((await put("branding", { app_name: "A" })).status).toBe(200);
		await settle();
		expect(await rows("entity_id = 'branding'")).toHaveLength(2);
		const all = await rows("entity_id = 'branding' ORDER BY rowid");
		expect(JSON.parse(all[1]?.details ?? "")).toEqual({
			fields: ["app_logo"],
			logo: "removed",
		});
		expect(all.map((r) => r.details).join()).not.toContain("secret-logo");
		// no logo key touched: no `logo` detail
		expect((await put("branding", { app_name: "B" })).status).toBe(200);
		await settle();
		expect(await rows("entity_id = 'branding'")).toHaveLength(3);
		const last = await rows(
			"entity_id = 'branding' ORDER BY rowid DESC LIMIT 1",
		);
		expect(JSON.parse(last[0]?.details ?? "")).toEqual({
			fields: ["app_name"],
		});

		expect(
			(await put("printer", { connection: "bt://x", auto_print: true })).status,
		).toBe(200);
		expect(await details("printer")).toEqual([
			{ fields: ["connection", "auto_print"] },
		]);
		expect(
			(await put("printer", { connection: "bt://x", auto_print: true })).status,
		).toBe(200);
		expect((await put("printer", { paper_width: "oops" })).status).toBe(400);
		expect(await noRow("printer", "UPDATE")).toHaveLength(1);
	});

	it("shift open and close write one row each; failed open/close write none", async () => {
		const start = await call("POST", "/shifts/start", cashier, {
			startingCash: 1000,
		});
		expect(start.status).toBe(201);
		const id = (await start.json<{ data: { id: string } }>()).data.id;
		const open = await logRows(id);
		expect(open).toHaveLength(1);
		expect(open[0]).toMatchObject({
			action_type: "CREATE",
			entity_type: "SHIFT",
		});

		expect((await call("POST", "/shifts/start", cashier, {})).status).toBe(400);
		expect(
			(await call("POST", "/shifts/end", cashier, { endingCash: 900 })).status,
		).toBe(200);
		await settle();
		expect(await rows("entity_id = ?", id)).toHaveLength(2);
		const closed = await rows("entity_id = ? AND action_type = 'UPDATE'", id);
		expect(closed).toHaveLength(1);
		expect(JSON.parse(closed[0]?.details ?? "")).toMatchObject({
			status: "closed",
			expectedCash: 1000,
			endingCash: 900,
		});
		expect((await call("POST", "/shifts/end", cashier, {})).status).toBe(404);
		expect(await noRow(id)).toHaveLength(2);
	});

	it("DELETE logs only when a row was affected", async () => {
		await seedProduct("p-del", {
			name: "D",
			price: 1,
			costPrice: 1,
			stock: 1,
		});
		expect((await call("DELETE", "/products/p-del", admin)).status).toBe(200);
		expect(await logRows("p-del", "DELETE")).toHaveLength(1);
		// second delete: already in trash
		expect((await call("DELETE", "/products/p-del", admin)).status).toBe(404);
		expect((await call("DELETE", "/products/p-nope", admin)).status).toBe(404);
		expect(await noRow("p-nope", "DELETE")).toHaveLength(0);
		expect(await noRow("p-del", "DELETE")).toHaveLength(1);

		await db()
			.prepare("INSERT INTO categories (id, name) VALUES (9001, 'Cat')")
			.run();
		expect((await call("DELETE", "/categories/9001", mgr)).status).toBe(200);
		expect(await logRows("9001", "DELETE")).toHaveLength(1);
		expect((await call("DELETE", "/categories/9001", mgr)).status).toBe(404);
		expect((await call("DELETE", "/categories/9999", mgr)).status).toBe(404);
		expect(await noRow("9999", "DELETE")).toHaveLength(0);
		expect(await noRow("9001", "DELETE")).toHaveLength(1);

		expect((await call("DELETE", "/users/u-nope", admin)).status).toBe(404);
		expect(await noRow("u-nope", "DELETE")).toHaveLength(0);
		await seedUser("al-victim", "cashier", { name: "al-victim" });
		expect((await call("DELETE", "/users/al-victim", admin)).status).toBe(200);
		expect(await logRows("al-victim", "DELETE")).toHaveLength(1);
	});
});

describe("activity log: order, payment, cash and login rows", () => {
	let cashier = "";
	let mgr = "";
	let n = 0;
	const post = (path: string, cookie: string, body?: unknown) =>
		call("POST", path, cookie, body, { "Idempotency-Key": `alp-${++n}` });
	const product = async (stock = 10) => {
		const id = `alp-p-${++n}`;
		await seedProduct(id, { price: 5000, costPrice: 1000, stock });
		return id;
	};
	const newOrder = async (cookie = cashier) => {
		const res = await post("/orders", cookie, {
			items: [{ productId: await product(), quantity: 1 }],
		});
		expect(res.status).toBe(201);
		return (await res.json<{ data: { id: string } }>()).data.id;
	};

	beforeAll(async () => {
		await db()
			.prepare(
				"INSERT OR IGNORE INTO payment_methods (id, name) VALUES (1, 'Tunai')",
			)
			.run();
		await seedUser("alp-cash", "cashier", { name: "alp-cash" });
		await db()
			.prepare(
				"INSERT INTO shifts (id, user_id, status) VALUES ('alp-shift', 'alp-cash', 'open')",
			)
			.run();
		await seedUser("alp-mgr", "manager", { name: "alp-mgr" });
		cashier = await signIn("alp-cash");
		mgr = await signIn("alp-mgr");
	});

	it("LOG-P14 create order, cash payment and cancel each write one row", async () => {
		const id = await newOrder();
		const created = await logRows(id);
		expect(created).toHaveLength(1);
		expect(created[0]).toMatchObject({
			user_id: "alp-cash",
			action_type: "CREATE",
			entity_type: "ORDER",
		});
		expect(JSON.parse(created[0]?.details ?? "")).toMatchObject({
			netTotal: 5000,
		});

		const pay = await post(`/orders/${id}/pay/manual`, cashier, {
			paymentMethodId: 1,
			cashReceived: 5000,
		});
		expect(pay.status).toBe(200);
		expect(await logRows(id, "PROCESS_PAYMENT")).toHaveLength(1);

		const open = await newOrder();
		expect((await post(`/orders/${open}/cancel`, cashier, {})).status).toBe(
			200,
		);
		const cancelled = await logRows(open, "CANCEL");
		expect(cancelled).toHaveLength(1);
		expect(cancelled[0]).toMatchObject({ entity_type: "ORDER" });
		expect(await logRows(open)).toHaveLength(2);
	});

	it("LOG-N11 rejected create, payment and cancel write no row", async () => {
		const createRows = () =>
			rows(
				"action_type = 'CREATE' AND entity_type = 'ORDER' AND user_id = 'alp-cash'",
			);
		const createdBefore = (await createRows()).length;
		const stock = await product(1);
		const bad = await post("/orders", cashier, {
			items: [{ productId: stock, quantity: 99 }],
		});
		expect(bad.status).toBe(409);
		expect((await post("/orders", cashier, { items: [] })).status).toBe(400);
		await settle();
		expect(await createRows()).toHaveLength(createdBefore);

		const id = await newOrder();
		const before = (await logRows(id)).length;
		// cash below the net total
		expect(
			(
				await post(`/orders/${id}/pay/manual`, cashier, {
					paymentMethodId: 1,
					cashReceived: 1,
				})
			).status,
		).toBe(400);
		expect(await noRow(id, "PROCESS_PAYMENT")).toHaveLength(0);
		expect((await post("/orders/alp-none/cancel", cashier, {})).status).toBe(
			404,
		);
		expect(await noRow("alp-none")).toHaveLength(0);

		// cashier cannot cancel a paid order
		await post(`/orders/${id}/pay/manual`, cashier, { cashReceived: 5000 });
		expect((await post(`/orders/${id}/cancel`, cashier, {})).status).toBe(403);
		expect(await noRow(id, "CANCEL")).toHaveLength(0);
		expect((await logRows(id)).length).toBe(before + 1);
		// manager cancel works and cancelling twice logs once
		expect((await post(`/orders/${id}/cancel`, mgr, {})).status).toBe(200);
		expect((await post(`/orders/${id}/cancel`, mgr, {})).status).toBe(400);
		expect(await logRows(id, "CANCEL")).toHaveLength(1);
	});

	it("LOG-P15 cash-in / cash-out write one CREATE row, none for an invalid payload or no open shift", async () => {
		// cash payments above needed this shift (#489); LOG-P15 opens its own
		await db()
			.prepare("UPDATE shifts SET status = 'closed' WHERE id = 'alp-shift'")
			.run();
		const start = await call("POST", "/shifts/start", cashier, {
			startingCash: 1000,
		});
		const id = (await start.json<{ data: { id: string } }>()).data.id;
		const cash = (body: unknown) =>
			call("POST", "/shifts/cash-transaction", cashier, body);
		const tx = { shiftId: id, amount: 500, type: "in", category: "float" };
		const where = "entity_id = ? AND action_type = 'CREATE'";

		expect((await cash({ ...tx, amount: -1 })).status).toBe(400);
		expect((await cash({ ...tx, shiftId: "nope" })).status).toBe(404);
		await settle();
		expect(await rows(where, id)).toHaveLength(1); // shift start only

		expect((await cash(tx)).status).toBe(201);
		expect(
			(await cash({ ...tx, type: "out", description: "secret" })).status,
		).toBe(201);
		await settle();
		const r = await rows(`${where} AND details LIKE '%category%'`, id);
		expect(r).toHaveLength(2);
		expect(r[0]).toMatchObject({ entity_type: "SHIFT" });
		expect(JSON.parse(r[0]?.details ?? "")).toEqual({
			shiftId: id,
			type: "in",
			amount: 500,
			category: "float",
		});
		expect(JSON.stringify(r)).not.toContain("secret");

		expect((await call("POST", "/shifts/end", cashier, {})).status).toBe(200);
		expect((await cash(tx)).status).toBe(404);
		await settle();
		expect(
			await rows(`${where} AND details LIKE '%category%'`, id),
		).toHaveLength(2);
	});

	it("LOG-P16 successful login writes one LOGIN_SUCCESS row without credentials", async () => {
		await seedUser("alp-login", "cashier", { name: "alp-login" });
		const res = await signInRaw("alp-login@example.com", "password123");
		expect(res.status).toBe(200);
		const token = (await res.clone().json<{ token?: string }>()).token ?? "";
		expect(token).not.toBe("");
		const r = await logRows("alp-login", "LOGIN_SUCCESS");
		expect(r).toHaveLength(1);
		expect(r[0]).toMatchObject({
			user_id: "alp-login",
			entity_type: "USER",
			details: null,
		});
		const dump = JSON.stringify(r);
		expect(dump).not.toContain("password123");
		expect(dump).not.toContain(token);
		expect(dump).not.toContain("alp-login@example.com");
	});

	it("LOG-N12 failed login writes no LOGIN_SUCCESS row", async () => {
		await seedUser("alp-bad", "cashier", { name: "alp-bad" });
		expect(
			(await signInRaw("alp-bad@example.com", "wrong-password")).status,
		).toBe(401);
		expect(await noRow("alp-bad", "LOGIN_SUCCESS")).toHaveLength(0);
	});
});

describe("GET /activity-logs paging and filters", () => {
	let admin = "";
	let mgr = "";
	type Page = {
		data: {
			id: string;
			actionType: string;
			entityType: string;
			userId: string | null;
			createdAt: string;
		}[];
		total: number;
		page: number;
		limit: number;
	};
	const list = async (qs = "", cookie = admin) => {
		const res = await fetchApp(`${API}/activity-logs${qs}`, {
			headers: { Cookie: cookie },
		});
		return { res, body: (await res.json()) as Page };
	};

	beforeAll(async () => {
		await seedUser("pg-admin", "admin", { name: "pg-admin" });
		await seedUser("pg-mgr", "manager", { name: "pg-mgr" });
		await seedUser("pg-u1", "cashier", { name: "pg-u1" });
		admin = await signIn("pg-admin");
		mgr = await signIn("pg-mgr");
		// 120 rows, one per minute from 2030-01-01 00:00 (id sorts with time)
		const stmts = [];
		for (let i = 0; i < 120; i++) {
			const t = new Date(Date.UTC(2030, 0, 1, 0, i)).toISOString();
			stmts.push(
				db()
					.prepare(
						"INSERT INTO activity_logs (id, user_id, action_type, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
					)
					.bind(
						`seed-${String(i).padStart(3, "0")}`,
						i % 4 === 0 ? "pg-u1" : "pg-admin",
						i % 3 === 0 ? "DELETE" : "CREATE",
						i % 2 === 0 ? "ORDER" : "PRODUCT",
						`e${i}`,
						`${t.slice(0, 10)} ${t.slice(11, 19)}`,
					),
			);
		}
		await db().batch(stmts);
	});

	it("no page and no limit keeps the legacy answer: newest 100, limit 100, real total", async () => {
		const { res, body } = await list();
		expect(res.status).toBe(200);
		expect(body.data).toHaveLength(100);
		expect(body.page).toBe(1);
		expect(body.limit).toBe(100);
		expect(body.total).toBeGreaterThanOrEqual(120);
		expect(body.data[0]?.id).toBe("seed-119");
		const times = body.data.map((r) => r.createdAt);
		expect([...times].sort().reverse()).toEqual(times);
		const filtered = await list("?actionType=DELETE");
		expect(filtered.body.limit).toBe(100);
		expect(filtered.body.data).toHaveLength(40);
	});

	it("page alone defaults limit to 20; limit alone starts at page 1", async () => {
		const p = await list("?page=2");
		expect(p.body.limit).toBe(20);
		expect(p.body.data).toHaveLength(20);
		expect(p.body.data[0]?.id).toBe("seed-099");
		const l = await list("?limit=5");
		expect(l.body.page).toBe(1);
		expect(l.body.data).toHaveLength(5);
	});

	it("pages past 100 rows without overlap", async () => {
		const seen = new Set<string>();
		for (let page = 1; page <= 3; page++) {
			const { body } = await list(`?page=${page}&limit=50`);
			expect(body.data.length).toBeGreaterThan(0);
			for (const r of body.data) {
				expect(seen.has(r.id)).toBe(false);
				seen.add(r.id);
			}
		}
		expect(seen.has("seed-000")).toBe(true);
		const { body: last } = await list("?page=2&limit=100");
		expect(last.data.some((r) => r.id === "seed-000")).toBe(true);
		const { body: beyond } = await list("?page=9999");
		expect(beyond.data).toEqual([]);
		expect(beyond.total).toBeGreaterThanOrEqual(120);
	});

	it("filters by actionType, entityType, userId and date range", async () => {
		const del = await list("?actionType=DELETE&limit=100");
		expect(del.body.total).toBe(40);
		expect(del.body.data.every((r) => r.actionType === "DELETE")).toBe(true);

		const prod = await list("?entityType=PRODUCT&limit=100");
		expect(prod.body.total).toBe(60);
		expect(prod.body.data.every((r) => r.entityType === "PRODUCT")).toBe(true);

		const u1 = await list("?userId=pg-u1&limit=100");
		expect(u1.body.total).toBe(30);
		expect(u1.body.data.every((r) => r.userId === "pg-u1")).toBe(true);

		const range = await list(
			"?from=2030-01-01T00:10:00Z&to=2030-01-01T00:19:59Z&limit=100",
		);
		expect(range.body.total).toBe(10);
		const day = await list("?from=2030-01-01&to=2030-01-01&limit=100");
		expect(day.body.total).toBe(120);
		const none = await list("?from=2040-01-01");
		expect(none.body.total).toBe(0);

		const combo = await list(
			"?actionType=DELETE&entityType=ORDER&userId=pg-u1&from=2030-01-01&limit=100",
		);
		// i % 3 == 0, i even, i % 4 == 0  => i % 12 == 0
		expect(combo.body.total).toBe(10);
	});

	it("search matches each field case-insensitively and total counts the filtered set", async () => {
		const stmts = [
			["srch-1", "pg-u1", "CREATE", "ORDER", "needle-id", null],
			["srch-2", "pg-admin", "LOGIN_FAILED", "USER", "x2", null],
			[
				"srch-3",
				"pg-admin",
				"CREATE",
				"SHIFT",
				"x3",
				'{"note":"zebra stripe"}',
			],
			["srch-4", "pg-admin", "CREATE", "ORDER", "50%_off\\", null],
			["srch-5", "pg-admin", "CREATE", "ORDER", "50xoff", null],
		].map(([id, u, a, e, eid, d], i) =>
			db()
				.prepare(
					"INSERT INTO activity_logs (id, user_id, action_type, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
				)
				.bind(id, u, a, e, eid, d, `2031-01-01 00:00:0${i}`),
		);
		await db().batch(stmts);
		const ids = async (qs: string) =>
			(await list(`?from=2031-01-01&${qs}&limit=100`)).body.data
				.map((r) => r.id)
				.sort();
		expect(await ids("search=NEEDLE")).toEqual(["srch-1"]);
		expect(await ids("search=login_failed")).toEqual(["srch-2"]);
		expect(await ids("search=shift")).toEqual(["srch-3"]);
		expect(await ids("search=ZEBRA")).toEqual(["srch-3"]);
		expect(await ids("search=pg-u1")).toEqual(["srch-1"]);
		// wildcards are literal: `_`, `%` and `\\` match only themselves
		expect(await ids("search=" + encodeURIComponent("50%_off\\"))).toEqual([
			"srch-4",
		]);
		expect(await ids("search=" + encodeURIComponent("0%_o"))).toEqual([
			"srch-4",
		]);
		expect(await ids("search=50_off")).toEqual([]);
		expect(await ids("search=50%25off")).toEqual([]);
		expect(await ids("search=" + encodeURIComponent("%"))).toEqual(["srch-4"]);
		expect(await ids("search=" + encodeURIComponent("\\"))).toEqual(["srch-4"]);
		const { body } = await list("?from=2031-01-01&search=zebra&limit=1");
		expect(body.total).toBe(1);
		expect((await list("?search=nomatch-xyz")).body.total).toBe(0);
		const both = await list(
			"?from=2031-01-01&search=pg-admin&actionType=LOGIN_FAILED",
		);
		expect(both.body.total).toBe(1);
		const blank = await list("?search=%20%20");
		expect(blank.body.total).toBe((await list()).body.total);
		await db()
			.prepare("DELETE FROM activity_logs WHERE id LIKE 'srch-%'")
			.run();
	});

	it.each([
		`?search=${"a".repeat(101)}`,
		"?page=0",
		"?page=x",
		"?limit=0",
		"?limit=101",
		"?limit=1.5",
		"?from=yesterday",
		"?to=2030-13-45",
		"?from=2030-02-01&to=2030-01-01",
		"?actionType=drop%20table",
		"?entityType=lower",
		"?userId=",
	])("answers 400 for %s", async (qs) => {
		const { res } = await list(qs);
		expect(res.status).toBe(400);
	});

	it("stays admin only", async () => {
		expect((await list("", mgr)).res.status).toBe(403);
		expect((await fetchApp(`${API}/activity-logs`)).status).toBe(401);
	});
});

describe("failed logins", () => {
	beforeAll(async () => {
		await seedUser("fl-user", "cashier", { name: "fl-user" });
	});

	const failed = async () =>
		(await rows("action_type = 'LOGIN_FAILED' ORDER BY created_at, rowid")).map(
			(r) => r,
		);

	it("writes one row for a wrong password and one for an unknown email, indistinguishable, no email or password", async () => {
		const before = (await failed()).length;
		const secret = "Sup3r-secret-pw";
		const known = await signInRaw("fl-user@example.com", secret, "9.9.9.9");
		const unknown = await signInRaw(
			"nobody-here@example.com",
			secret,
			"9.9.9.9",
		);
		expect(known.status).toBe(unknown.status);
		expect(known.status).toBe(401);
		expect(await known.text()).toBe(await unknown.text());

		await settle();
		expect((await failed()).length).toBe(before + 2);
		const [a, b] = (await failed()).slice(before);
		for (const r of [a, b]) {
			expect(r).toMatchObject({
				user_id: null,
				action_type: "LOGIN_FAILED",
				entity_type: "USER",
				entity_id: "login",
			});
			const dump = JSON.stringify(r).toLowerCase();
			expect(dump).not.toContain("fl-user");
			expect(dump).not.toContain("nobody-here");
			expect(dump).not.toContain("example.com");
			expect(dump).not.toContain(secret.toLowerCase());
		}
		// same shape for both; only the per-IP counter moves
		expect(a?.entity_id).toBe(b?.entity_id);
		expect(a && JSON.parse(a.details ?? "")).toEqual({
			ip: "9.9.9.9",
			failedLastHour: 1,
		});
		expect(b && JSON.parse(b.details ?? "")).toEqual({
			ip: "9.9.9.9",
			failedLastHour: 2,
		});

		// another IP counts on its own
		await signInRaw("fl-user@example.com", "bad", "8.8.8.8");
		await settle();
		expect((await failed()).length).toBe(before + 3);
		const c = (await failed()).at(-1);
		expect(JSON.parse(c?.details ?? "")).toEqual({
			ip: "8.8.8.8",
			failedLastHour: 1,
		});
	});

	it("a successful login writes no LOGIN_FAILED row", async () => {
		const before = (await failed()).length;
		expect((await signInRaw("fl-user@example.com", "password123")).status).toBe(
			200,
		);
		await settle();
		expect((await failed()).length).toBe(before);
	});

	it("still answers 401 when the log insert fails", async () => {
		await db()
			.prepare("ALTER TABLE activity_logs RENAME TO activity_logs_off")
			.run();
		const errors = vi.spyOn(console, "error").mockImplementation(() => {});
		try {
			const res = await signInRaw("fl-user@example.com", "wrong");
			expect(res.status).toBe(401);
			await settle();
			expect(errors).toHaveBeenCalledWith(
				expect.stringContaining("activity_log_failed"),
			);
		} finally {
			errors.mockRestore();
			await db()
				.prepare("ALTER TABLE activity_logs_off RENAME TO activity_logs")
				.run();
		}
	});
});

describe("GET /activity-logs/users", () => {
	let admin = "";
	let viewer = "";
	let cashier = "";
	const get = (qs: string, cookie: string) =>
		call("GET", `/activity-logs/users${qs}`, cookie);

	beforeAll(async () => {
		await seedUser("alu-admin", "admin", { name: "alu-admin" });
		await seedUser("alu-cash", "cashier", { name: "alu-cash" });
		await seedUser("alu-view", "cashier", { name: "alu-view" });
		// Custom role: activity_log.view only, no user.read.
		await db()
			.prepare(
				"INSERT INTO roles (id, name, permissions, is_system, created_at, updated_at) VALUES ('role-alu', 'alu-viewer', '[\"activity_log.view\"]', 0, 0, 0)",
			)
			.run();
		await db()
			.prepare("UPDATE user SET role_id = 'role-alu' WHERE id = 'alu-view'")
			.run();
		admin = await signIn("alu-admin");
		cashier = await signIn("alu-cash");
		viewer = await signIn("alu-view");
	});

	// PNTC: LOG-P17
	it("log viewer without user.read gets only id, name, email, searched by name or email", async () => {
		expect((await call("GET", "/users", viewer)).status).toBe(403);
		const all = await get("", viewer);
		expect(all.status).toBe(200);
		const data = (await all.json<{ data: Record<string, unknown>[] }>()).data;
		expect(data.length).toBeGreaterThanOrEqual(3);
		for (const u of data)
			expect(Object.keys(u).sort()).toEqual(["email", "id", "name"]);

		const byName = await get("?q=ALU-ADM", admin);
		expect(
			(await byName.json<{ data: { id: string }[] }>()).data.map((u) => u.id),
		).toEqual(["alu-admin"]);
		const byEmail = await get("?q=alu-cash@example", viewer);
		expect(
			(await byEmail.json<{ data: { id: string }[] }>()).data.map((u) => u.id),
		).toEqual(["alu-cash"]);
		const none = await get("?q=zzz-none", viewer);
		expect((await none.json<{ data: unknown[] }>()).data).toEqual([]);
		// `%` and `_` match only themselves
		const wild = await get("?q=%25", viewer);
		expect((await wild.json<{ data: unknown[] }>()).data).toEqual([]);
		const capped = await get("?limit=2", viewer);
		expect((await capped.json<{ data: unknown[] }>()).data).toHaveLength(2);
	});

	// PNTC: LOG-N13
	it("role without activity_log.view gets 403, no session 401, bad params 400", async () => {
		expect((await get("", cashier)).status).toBe(403);
		expect((await fetchApp(`${API}/activity-logs/users`)).status).toBe(401);
		expect((await get("?limit=0", admin)).status).toBe(400);
		expect((await get("?limit=51", admin)).status).toBe(400);
		expect((await get(`?q=${"a".repeat(101)}`, admin)).status).toBe(400);
	});
});

describe("GET /activity-logs/export", () => {
	// PNTC: LOG-P18
	it("LOG-P18 returns CSV for activity_log.export holder and 403 without permission", async () => {
		await seedUser("exp-user", "cashier", { name: "exp-user" });
		await seedUser("exp-view-only", "cashier", { name: "exp-view-only" });
		await db().batch([
			db().prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system, created_at, updated_at) VALUES ('role-log-export', 'log-exporter', '[\"activity_log.export\"]', 0, 0, 0)",
			),
			db().prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system, created_at, updated_at) VALUES ('role-log-view', 'log-viewer', '[\"activity_log.view\"]', 0, 0, 0)",
			),
			db().prepare(
				"UPDATE user SET role_id = 'role-log-export' WHERE id = 'exp-user'",
			),
			db().prepare(
				"UPDATE user SET role_id = 'role-log-view' WHERE id = 'exp-view-only'",
			),
		]);
		const exporter = await signIn("exp-user");
		const viewerOnly = await signIn("exp-view-only");

		expect((await fetchApp(`${API}/activity-logs/export`)).status).toBe(401);
		expect(
			(await call("GET", "/activity-logs/export", viewerOnly)).status,
		).toBe(403);

		const res = await call("GET", "/activity-logs/export", exporter);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toContain("text/csv");
		const text = await res.text();
		expect(text.split("\r\n")[0]).toBe(
			"id,created_at,user_name,action_type,entity_type,entity_id,details",
		);
	});
});
