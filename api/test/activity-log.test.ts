/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { hashPassword } from "better-auth/crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const API = `${BASE}/api/v1`;
const ORIGIN = "http://localhost:5173";

async function seedUser(id: string, role: "cashier" | "manager" | "admin") {
	const hash = await hashPassword("password123");
	const now = Date.now();
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ('role-' || ?), 1, ?, ?)",
		)
		.bind(id, id, `${id}@example.com`, role, role, now, now)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
}

const signInRaw = (email: string, password: string, ip?: string) =>
	SELF.fetch(`${BASE}/api/auth/sign-in/email`, {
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
	SELF.fetch(`${API}${path}`, {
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

// The insert runs in waitUntil after the response: wait for the first row, then settle.
async function logRows(entityId: string, action?: string) {
	const where = action
		? "entity_id = ? AND action_type = ?"
		: "entity_id = ? AND action_type != 'LOGIN_SUCCESS'";
	const args = action ? [entityId, action] : [entityId];
	await vi.waitFor(async () =>
		expect((await rows(where, ...args)).length).toBeGreaterThan(0),
	);
	await new Promise((r) => setTimeout(r, 60));
	return rows(where, ...args);
}
const noRow = async (entityId: string, action?: string) => {
	await new Promise((r) => setTimeout(r, 100));
	return rows(
		action
			? "entity_id = ? AND action_type = ?"
			: "entity_id = ? AND action_type != 'LOGIN_SUCCESS'",
		...(action ? [entityId, action] : [entityId]),
	);
};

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
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await db()
			.prepare("INSERT INTO payment_methods (id, name) VALUES (1, 'Tunai')")
			.run();
		await seedUser("al-admin", "admin");
		await seedUser("al-mgr", "manager");
		await seedUser("al-cash", "cashier");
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
			return SELF.fetch(`${API}/orders/midtrans-notification`, {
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
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock, deleted_at) VALUES ('p-rs', 'Gone', 100, 50, 1, datetime('now'))",
			)
			.run();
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

		const up = await SELF.fetch(`${API}/products/p-rs/image`, {
			method: "POST",
			headers: { Cookie: mgr, Origin: ORIGIN },
			body: form("image"),
		});
		expect(up.status).toBe(200);
		await vi.waitFor(async () =>
			expect(await rows("entity_id = 'p-rs'")).toHaveLength(2),
		);
		const missing = await SELF.fetch(`${API}/products/p-none/image`, {
			method: "POST",
			headers: { Cookie: mgr, Origin: ORIGIN },
			body: form("image"),
		});
		expect(missing.status).toBe(200); // existing behavior: upload still answers 200
		expect(await noRow("p-none")).toHaveLength(0);
	});

	it("logo upload writes one SETTINGS row; a bad file writes none", async () => {
		const up = await SELF.fetch(`${API}/settings/branding/logo`, {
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
		const bad = await SELF.fetch(`${API}/settings/branding/logo`, {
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
		await vi.waitFor(async () =>
			expect(await rows("entity_id = 'branding'")).toHaveLength(2),
		);
		const all = await rows("entity_id = 'branding' ORDER BY rowid");
		expect(JSON.parse(all[1]?.details ?? "")).toEqual({
			fields: ["app_logo"],
			logo: "removed",
		});
		expect(all.map((r) => r.details).join()).not.toContain("secret-logo");
		// no logo key touched: no `logo` detail
		expect((await put("branding", { app_name: "B" })).status).toBe(200);
		await vi.waitFor(async () =>
			expect(await rows("entity_id = 'branding'")).toHaveLength(3),
		);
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
		await vi.waitFor(async () =>
			expect(await rows("entity_id = ?", id)).toHaveLength(2),
		);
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
		await db()
			.prepare(
				"INSERT INTO products (id, name, price, cost_price, stock) VALUES ('p-del', 'D', 1, 1, 1)",
			)
			.run();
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
		await seedUser("al-victim", "cashier");
		expect((await call("DELETE", "/users/al-victim", admin)).status).toBe(200);
		expect(await logRows("al-victim", "DELETE")).toHaveLength(1);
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
		const res = await SELF.fetch(`${API}/activity-logs${qs}`, {
			headers: { Cookie: cookie },
		});
		return { res, body: (await res.json()) as Page };
	};

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await seedUser("pg-admin", "admin");
		await seedUser("pg-mgr", "manager");
		await seedUser("pg-u1", "cashier");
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
		const none = await list("?from=2031-01-01");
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
		expect(blank.body.total).toBeGreaterThanOrEqual(125);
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
		expect((await SELF.fetch(`${API}/activity-logs`)).status).toBe(401);
	});
});

describe("failed logins", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		await seedUser("fl-user", "cashier");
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

		await vi.waitFor(async () =>
			expect((await failed()).length).toBe(before + 2),
		);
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
		await vi.waitFor(async () =>
			expect((await failed()).length).toBe(before + 3),
		);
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
		await new Promise((r) => setTimeout(r, 100));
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
			await vi.waitFor(() =>
				expect(errors).toHaveBeenCalledWith(
					expect.stringContaining("activity_log_failed"),
				),
			);
		} finally {
			errors.mockRestore();
			await db()
				.prepare("ALTER TABLE activity_logs_off RENAME TO activity_logs")
				.run();
		}
	});
});
