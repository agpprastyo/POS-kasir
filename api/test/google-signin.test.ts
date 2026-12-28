/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import {
	BLOCKED_AUTH_PATHS,
	BLOCKED_AUTH_PREFIX,
	createAuth,
} from "../src/lib/betterAuth";
import { seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const CERTS = "https://www.googleapis.com/oauth2/v3/certs";
const CLIENT_ID = "web-client-id.apps.googleusercontent.com";
const KID = "test-kid";

const b64u = (b: ArrayBuffer | string) =>
	btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b)))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");

const genKey = () =>
	crypto.subtle.generateKey(
		{
			name: "RSASSA-PKCS1-v1_5",
			modulusLength: 2048,
			publicExponent: new Uint8Array([1, 0, 1]),
			hash: "SHA-256",
		},
		true,
		["sign", "verify"],
	) as Promise<CryptoKeyPair>;

let good: CryptoKeyPair;
let other: CryptoKeyPair;
let jwk: object;

async function idToken(
	claims: Record<string, unknown>,
	opts: { key?: CryptoKeyPair; alg?: string } = {},
) {
	const now = Math.floor(Date.now() / 1000);
	const payload = {
		iss: "https://accounts.google.com",
		aud: CLIENT_ID,
		sub: "google-sub-1",
		email: "g-user@example.com",
		email_verified: true,
		name: "G User",
		iat: now - 10,
		exp: now + 3000,
		...claims,
	};
	const head = b64u(
		JSON.stringify({ alg: opts.alg ?? "RS256", typ: "JWT", kid: KID }),
	);
	const body = `${head}.${b64u(JSON.stringify(payload))}`;
	const sig =
		opts.alg === "none"
			? ""
			: b64u(
					await crypto.subtle.sign(
						"RSASSA-PKCS1-v1_5",
						(opts.key ?? good).privateKey,
						new TextEncoder().encode(body),
					),
				);
	return `${body}.${sig}`;
}

let waiting: Promise<unknown>[] = [];
const ctx = {
	waitUntil: (p: Promise<unknown>) => {
		waiting.push(p);
	},
	passThroughOnException() {},
} as never;

// Seam: Better Auth loads Google's signing keys with fetch(CERTS). We answer that one URL with our own JWKS; the library still does signature, iss, aud, exp and max-age checks.
function mockFetch() {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const url = String(input instanceof Request ? input.url : input);
		if (url === CERTS) return Response.json({ keys: [jwk] });
		throw new Error(`unexpected fetch ${url}`);
	});
}

async function signInGoogle(
	token: string,
	over: Record<string, unknown> = {},
	body: Record<string, unknown> = {},
	headers: Record<string, string> = {},
) {
	const res = await worker.fetch(
		new Request(`${BASE}/api/auth/sign-in/social`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"CF-Connecting-IP": "9.9.9.9",
				...headers,
			},
			body: JSON.stringify({ provider: "google", idToken: { token }, ...body }),
		}),
		{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID, ...over } as never,
		ctx,
	);
	// activity rows are written in waitUntil: settle them before the test ends (isolated storage)
	await Promise.all(waiting);
	return res;
}

const products = (token: string) =>
	worker.fetch(
		new Request(`${BASE}/api/v1/products`, {
			headers: { Authorization: `Bearer ${token}` },
		}),
		{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never,
		ctx,
	);

const count = async (sql: string, ...args: unknown[]) =>
	(
		await db()
			.prepare(sql)
			.bind(...args)
			.first<{ n: number }>()
	)?.n;
const users = () => count("SELECT count(*) AS n FROM user");
const sessions = (userId: string) =>
	count("SELECT count(*) AS n FROM session WHERE user_id = ?", userId);
const googleAccounts = (userId: string) =>
	count(
		"SELECT count(*) AS n FROM account WHERE user_id = ? AND provider_id = 'google'",
		userId,
	);

const verified = (s: string) => ({
	email: `${s}@example.com`,
	sub: `sub-${s}`,
});

describe("google id-token sign-in (#520)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		good = await genKey();
		other = await genKey();
		jwk = {
			...((await crypto.subtle.exportKey("jwk", good.publicKey)) as object),
			kid: KID,
			alg: "RS256",
			use: "sig",
		};
	});
	afterEach(() => {
		vi.restoreAllMocks();
		waiting = [];
	});

	// PNTC: AUTH-P27
	it("AUTH-P27 valid token for an existing active user gives set-auth-token; Bearer works; LOGIN_SUCCESS logged", async () => {
		mockFetch();
		await seedUser("g-ok", "cashier");
		const before = await users();
		const token = await idToken(verified("g-ok"));
		const res = await signInGoogle(token);
		expect(res.status).toBe(200);
		const bearer = res.headers.get("set-auth-token");
		expect(bearer).toBeTruthy();
		// #357: user.role (name from roles) stays in the answer after the column drop
		expect(
			((await res.json()) as { user: { id: string; role: string } }).user,
		).toMatchObject({ id: "g-ok", role: "cashier" });
		expect(await users()).toBe(before);
		expect(await googleAccounts("g-ok")).toBe(1);
		expect((await products(bearer as string)).status).toBe(200);

		// already linked: second sign-in reuses the account row
		const again = await signInGoogle(await idToken(verified("g-ok")));
		expect(again.status).toBe(200);
		expect(await googleAccounts("g-ok")).toBe(1);

		expect(
			await count(
				"SELECT count(*) AS n FROM activity_logs WHERE user_id = 'g-ok' AND action_type = 'LOGIN_SUCCESS'",
			),
		).toBe(2);
		// PNTC: AUTH-N67 the raw Google ID token (email, name, sub) is never kept in D1, on link or on later sign-ins
		expect(
			await count(
				"SELECT count(*) AS n FROM account WHERE user_id = 'g-ok' AND provider_id = 'google' AND (id_token IS NOT NULL OR access_token IS NOT NULL OR refresh_token IS NOT NULL)",
			),
		).toBe(0);
	});

	// PNTC: AUTH-P30
	it("AUTH-P30 valid token + stale cookie + no Origin signs in with set-auth-token", async () => {
		mockFetch();
		await seedUser("g-native", "cashier");
		const res = await signInGoogle(
			await idToken(verified("g-native")),
			{},
			{},
			{ Cookie: "better-auth.session_token=stale" },
		);
		expect(res.status).toBe(200);
		expect(res.headers.get("set-auth-token")).toBeTruthy();
	});

	// PNTC: AUTH-P28
	it("AUTH-P28 feature is off while GOOGLE_CLIENT_ID is unset", async () => {
		const spy = mockFetch();
		await seedUser("g-off", "cashier");
		const res = await signInGoogle(await idToken(verified("g-off")), {
			GOOGLE_CLIENT_ID: undefined,
		});
		expect(res.status).toBe(404);
		expect(res.headers.get("set-auth-token")).toBeNull();
		expect(await sessions("g-off")).toBe(0);
		expect(await googleAccounts("g-off")).toBe(0);
		expect(spy).not.toHaveBeenCalled();
	});

	// PNTC: AUTH-N64
	it("AUTH-N64 request without idToken.token (redirect flow) is 400, nothing is fetched or written", async () => {
		const spy = mockFetch();
		const before = await count("SELECT count(*) AS n FROM session");
		for (const body of [
			{ provider: "google" },
			{ provider: "google", idToken: {} },
		]) {
			const res = await worker.fetch(
				new Request(`${BASE}/api/auth/sign-in/social`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}),
				{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never,
				ctx,
			);
			expect(res.status).toBe(400);
		}
		const bad = await worker.fetch(
			new Request(`${BASE}/api/auth/sign-in/social`, {
				method: "POST",
				body: "x",
			}),
			{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never,
			ctx,
		);
		expect(bad.status).toBe(400);
		expect(spy).not.toHaveBeenCalled();
		expect(await count("SELECT count(*) AS n FROM session")).toBe(before);
	});

	// PNTC: AUTH-P29
	it("AUTH-P29 no Turnstile header needed even with TURNSTILE_SECRET set; the email route still needs it", async () => {
		const spy = mockFetch();
		await seedUser("g-ts", "cashier");
		const res = await signInGoogle(await idToken(verified("g-ts")), {
			TURNSTILE_SECRET: "s",
		});
		expect(res.status).toBe(200);
		expect(spy.mock.calls.map((c) => String(c[0]))).toEqual([CERTS]);

		const email = await worker.fetch(
			new Request(`${BASE}/api/auth/sign-in/email`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: "g-ts@example.com", password: "x" }),
			}),
			{ ...env, TURNSTILE_SECRET: "s" } as never,
			ctx,
		);
		expect(email.status).toBe(403);
	});

	// PNTC: AUTH-N55
	it("AUTH-N55 wrong audience is rejected", async () => {
		mockFetch();
		await seedUser("g-aud", "cashier");
		for (const aud of ["other-client.apps.googleusercontent.com", ["x", "y"]]) {
			const res = await signInGoogle(
				await idToken({ ...verified("g-aud"), aud }),
			);
			expect(res.status).toBe(401);
			expect(res.headers.get("set-auth-token")).toBeNull();
		}
		expect(await sessions("g-aud")).toBe(0);
		expect(await googleAccounts("g-aud")).toBe(0);
	});

	// PNTC: AUTH-N56
	it("AUTH-N56 expired, wrong issuer and too old tokens are rejected", async () => {
		mockFetch();
		await seedUser("g-exp", "cashier");
		const now = Math.floor(Date.now() / 1000);
		const bad = [
			{ iat: now - 300, exp: now - 120 },
			{ iss: "https://evil.example.com" },
			{ iat: now - 7200, exp: now + 3000 },
		];
		for (const c of bad) {
			const res = await signInGoogle(
				await idToken({ ...verified("g-exp"), ...c }),
			);
			expect(res.status, JSON.stringify(c)).toBe(401);
		}
		expect(await sessions("g-exp")).toBe(0);
	});

	// PNTC: AUTH-N57
	it("AUTH-N57 bad signature, foreign key, alg none and garbage are rejected", async () => {
		mockFetch();
		await seedUser("g-sig", "cashier");
		const claims = verified("g-sig");
		const valid = await idToken(claims);
		const [h = "", p = "", s = ""] = valid.split(".");
		const forged = b64u(
			JSON.stringify({
				...JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/"))),
				email: "g-sig@example.com",
				sub: "evil",
			}),
		);
		const bad = [
			await idToken(claims, { key: other }),
			`${h}.${forged}.${s}`,
			`${h}.${p}.${s.slice(0, -4)}AAAA`,
			await idToken(claims, { alg: "none" }),
			await idToken(claims, { alg: "HS256" }),
			"garbage",
			"a.b.c",
		];
		for (const t of bad) {
			const res = await signInGoogle(t);
			expect(res.status, t.slice(0, 20)).toBe(401);
			expect(res.headers.get("set-auth-token")).toBeNull();
		}
		expect(await sessions("g-sig")).toBe(0);
		expect(await googleAccounts("g-sig")).toBe(0);
	});

	// PNTC: AUTH-N58
	it("AUTH-N58 email_verified=false is rejected, also for an account that is already linked", async () => {
		mockFetch();
		await seedUser("g-unv", "cashier");
		const claims = verified("g-unv");
		expect((await signInGoogle(await idToken(claims))).status).toBe(200);
		const sessionsBefore = await sessions("g-unv");
		for (const email_verified of [false, "false", undefined]) {
			const res = await signInGoogle(
				await idToken({ ...claims, email_verified }),
			);
			expect(res.status, String(email_verified)).toBe(403);
			expect(res.headers.get("set-auth-token")).toBeNull();
		}
		expect(await sessions("g-unv")).toBe(sessionsBefore);
	});

	// PNTC: AUTH-N59
	it("AUTH-N59 unknown email is rejected and no user, account or session row is created", async () => {
		mockFetch();
		const before = {
			u: await users(),
			a: await count("SELECT count(*) AS n FROM account"),
			s: await count("SELECT count(*) AS n FROM session"),
		};
		for (const body of [{}, { requestSignUp: true }]) {
			const res = await signInGoogle(
				await idToken({ email: "nobody@example.com", sub: "sub-nobody" }),
				{},
				body,
			);
			expect(res.status).toBe(401);
			expect(res.headers.get("set-auth-token")).toBeNull();
		}
		expect(await users()).toBe(before.u);
		expect(await count("SELECT count(*) AS n FROM account")).toBe(before.a);
		expect(await count("SELECT count(*) AS n FROM session")).toBe(before.s);
	});

	// PNTC: AUTH-N60
	it("AUTH-N60 inactive user gets no session and no usable token, linked or not", async () => {
		mockFetch();
		await seedUser("g-off1", "cashier", { isActive: false });
		const res = await signInGoogle(await idToken(verified("g-off1")));
		expect(res.status).toBe(403);
		expect(res.headers.get("set-auth-token")).toBeNull();
		// 403 on the social route leaves an audit row, like 401
		expect(
			await count(
				"SELECT count(*) AS n FROM activity_logs WHERE action_type = 'LOGIN_FAILED' AND json_extract(details, '$.ip') = '9.9.9.9'",
			),
		).toBeGreaterThanOrEqual(1);
		expect(await sessions("g-off1")).toBe(0);
		expect(await googleAccounts("g-off1")).toBe(0);

		// linked while active, deactivated afterwards
		await seedUser("g-off2", "cashier");
		const first = await signInGoogle(await idToken(verified("g-off2")));
		const live = first.headers.get("set-auth-token") as string;
		expect(live).toBeTruthy();
		await db()
			.prepare("UPDATE user SET is_active = 0 WHERE id = 'g-off2'")
			.run();
		const sessionsBefore = await sessions("g-off2");
		const res2 = await signInGoogle(await idToken(verified("g-off2")));
		expect(res2.status).toBe(403);
		expect(res2.headers.get("set-auth-token")).toBeNull();
		expect(await sessions("g-off2")).toBe(sessionsBefore);
		// the session issued before deactivation is cut by requireAuth, like the email path
		expect((await products(live)).status).toBe(403);
	});

	// PNTC: AUTH-N61
	it("AUTH-N61 11th attempt from one IP in 60 s is 429, even with a valid token", async () => {
		const spy = mockFetch();
		let n = 0;
		const keys: string[] = [];
		const LOGIN_LIMITER = {
			limit: async ({ key }: { key: string }) => {
				keys.push(key);
				return { success: ++n <= 10 };
			},
		};
		await seedUser("g-rl", "cashier");
		for (let i = 0; i < 10; i++) {
			const res = await signInGoogle("garbage", { LOGIN_LIMITER });
			expect(res.status).toBe(401);
		}
		const res = await signInGoogle(await idToken(verified("g-rl")), {
			LOGIN_LIMITER,
		});
		expect(res.status).toBe(429);
		expect(res.headers.get("Retry-After")).toBe("60");
		expect(res.headers.get("set-auth-token")).toBeNull();
		expect(new Set(keys)).toEqual(new Set(["9.9.9.9"]));
		expect(await sessions("g-rl")).toBe(0);
		expect(spy).not.toHaveBeenCalledWith(CERTS, expect.anything());
	});

	// PNTC: AUTH-N62
	it("AUTH-N62 no linking by unverified email: Google unverified, or local email unverified", async () => {
		mockFetch();
		await seedUser("g-lk1", "cashier");
		const res = await signInGoogle(
			await idToken({ ...verified("g-lk1"), email_verified: false }),
		);
		expect(res.status).toBe(401);
		expect(res.headers.get("set-auth-token")).toBeNull();
		expect(await googleAccounts("g-lk1")).toBe(0);
		expect(await sessions("g-lk1")).toBe(0);

		await seedUser("g-lk2", "cashier");
		await db()
			.prepare("UPDATE user SET email_verified = 0 WHERE id = 'g-lk2'")
			.run();
		const res2 = await signInGoogle(await idToken(verified("g-lk2")));
		expect(res2.status).toBe(401);
		expect(res2.headers.get("set-auth-token")).toBeNull();
		expect(await googleAccounts("g-lk2")).toBe(0);
		expect(await sessions("g-lk2")).toBe(0);
	});

	// PNTC: AUTH-N63
	it("AUTH-N63 same email, different Google subject cannot take over a linked account", async () => {
		mockFetch();
		await seedUser("g-sub", "cashier");
		expect((await signInGoogle(await idToken(verified("g-sub")))).status).toBe(
			200,
		);
		const res = await signInGoogle(
			await idToken({ ...verified("g-sub"), sub: "another-google-account" }),
		);
		expect(res.headers.get("set-auth-token")).toBeNull();
		expect(res.status).toBe(403);
		expect(await googleAccounts("g-sub")).toBe(1);
	});

	// PNTC: AUTH-N65
	it("AUTH-N65 account/social plugin routes are 404 with and without a session", async () => {
		mockFetch();
		await seedUser("g-blk", "cashier");
		const first = await signInGoogle(await idToken(verified("g-blk")));
		const bearer = first.headers.get("set-auth-token") as string;
		expect(bearer).toBeTruthy();
		const accountsBefore = await googleAccounts("g-blk");
		const routes: [string, string][] = [
			["POST", "/link-social"],
			["POST", "/unlink-account"],
			["POST", "/get-access-token"],
			["POST", "/refresh-token"],
			["GET", "/account-info"],
			["GET", "/callback/google"],
			["POST", "/callback/google"],
		];
		expect(
			routes
				.filter(([, p]) => !p.startsWith(BLOCKED_AUTH_PREFIX))
				.map(([, p]) => p),
		).toEqual(BLOCKED_AUTH_PATHS);
		for (const [method, path] of routes) {
			for (const auth of [undefined, `Bearer ${bearer}`]) {
				const res = await worker.fetch(
					new Request(`${BASE}/api/auth${path}`, {
						method,
						headers: {
							"Content-Type": "application/json",
							...(auth ? { Authorization: auth } : {}),
						},
						body:
							method === "POST"
								? JSON.stringify({
										provider: "google",
										providerId: "google",
										idToken: { token: await idToken(verified("g-blk")) },
									})
								: undefined,
						redirect: "manual",
					}),
					{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never,
					ctx,
				);
				expect(
					res.status,
					`${method} ${path} ${auth ? "session" : "anon"}`,
				).toBe(404);
			}
		}
		expect(await googleAccounts("g-blk")).toBe(accountsBefore);
		// sign-in itself is still served
		expect((await signInGoogle(await idToken(verified("g-blk")))).status).toBe(
			200,
		);
	});

	// PNTC: AUTH-N66
	it("AUTH-N66 every Better Auth route is classified by path and method; a library bump adding a route or method fails here", () => {
		// path -> sorted methods. Served as is (email flow, session) plus the single social entry point.
		const SERVED: Record<string, string> = {
			"/sign-in/social": "POST",
			"/get-session": "GET,POST",
			"/sign-out": "POST",
			"/sign-up/email": "POST",
			"/sign-in/email": "POST",
			"/reset-password": "POST",
			"/verify-password": "POST",
			"/verify-email": "GET",
			"/send-verification-email": "POST",
			"/change-email": "POST",
			"/change-password": "POST",
			"/update-session": "POST",
			"/update-user": "POST",
			"/delete-user": "POST",
			"/request-password-reset": "POST",
			"/reset-password/:token": "GET",
			"/list-sessions": "GET",
			"/revoke-session": "POST",
			"/revoke-sessions": "POST",
			"/revoke-other-sessions": "POST",
			"/list-accounts": "GET",
			"/delete-user/callback": "GET",
			"/two-factor/disable": "POST",
			"/two-factor/enable": "POST",
			"/two-factor/generate-backup-codes": "POST",
			"/two-factor/get-totp-uri": "POST",
			"/two-factor/send-otp": "POST",
			"/two-factor/verify-backup-code": "POST",
			"/two-factor/verify-otp": "POST",
			"/two-factor/verify-totp": "POST",
			"/ok": "GET",
			"/error": "GET",
		};
		// the guard in app.ts answers 404 for these on any method.
		const BLOCKED: Record<string, string> = {
			"/link-social": "POST",
			"/unlink-account": "POST",
			"/get-access-token": "POST",
			"/refresh-token": "POST",
			"/account-info": "GET",
			"/callback/:id": "GET,POST",
		};
		expect(
			Object.keys(BLOCKED).filter((p) => !p.startsWith(BLOCKED_AUTH_PREFIX)),
		).toEqual(BLOCKED_AUTH_PATHS);
		const expected = { ...SERVED, ...BLOCKED };
		type Api = Record<
			string,
			{ path?: string; options?: { method?: string | string[] } }
		>;
		// `setPassword` has no HTTP path (server-side only).
		const routes = (a: Api) => {
			const m = new Map<string, Set<string>>();
			for (const e of Object.values(a)) {
				if (!e.path) continue;
				const set = m.get(e.path) ?? new Set<string>();
				for (const x of [e.options?.method ?? []].flat()) set.add(x);
				m.set(e.path, set);
			}
			return Object.fromEntries(
				[...m].map(([p, set]) => [p, [...set].sort().join(",")]),
			);
		};
		const sorted = (o: Record<string, string>) =>
			Object.fromEntries(
				Object.entries(o).sort(([x], [y]) => x.localeCompare(y)),
			);
		const on = createAuth({ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never)
			.api as unknown as Api;
		expect(routes(on)).toEqual(sorted(expected));
		for (const p of BLOCKED_AUTH_PATHS) expect(SERVED[p], p).toBeUndefined();
		// the same routes exist with the provider off, nothing extra appears
		expect(routes(createAuth(env as never).api as unknown as Api)).toEqual(
			sorted(expected),
		);
	});

	// #532: lock today's behaviour of the account/user routes that stay served and touch Google rows.
	it("/list-accounts, /update-user, /delete-user act on the session owner only", async () => {
		mockFetch();
		await seedUser("g-own", "cashier");
		await seedUser("g-oth", "cashier");
		const own = (
			await signInGoogle(await idToken(verified("g-own")))
		).headers.get("set-auth-token") as string;
		await signInGoogle(await idToken(verified("g-oth")));
		const call = (
			method: string,
			path: string,
			auth?: string,
			body?: unknown,
		) =>
			worker.fetch(
				new Request(`${BASE}/api/auth${path}`, {
					method,
					headers: {
						"Content-Type": "application/json",
						...(auth ? { Authorization: `Bearer ${auth}` } : {}),
					},
					body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
				}),
				{ ...env, GOOGLE_CLIENT_ID: CLIENT_ID } as never,
				ctx,
			);
		const accountRows = () =>
			count("SELECT count(*) AS n FROM account WHERE provider_id = 'google'");

		for (const [m, p] of [
			["GET", "/list-accounts"],
			["POST", "/update-user"],
			["POST", "/delete-user"],
		]) {
			expect(
				(await call(m as string, p as string, undefined, {})).status,
				p,
			).toBe(401);
		}

		const res = await call("GET", "/list-accounts", own);
		expect(res.status).toBe(200);
		const list = (await res.json()) as Record<string, unknown>[];
		expect(list.every((a) => a.userId === "g-own")).toBe(true);
		const google = list.find((a) => a.providerId === "google");
		// the Google `sub` is exposed to its owner as accountId (see docs/security.md)
		expect(google?.accountId).toBe("sub-g-own");
		// no secrets: password and tokens never leave the server
		for (const a of list) {
			expect(Object.keys(a).sort()).toEqual([
				"accountId",
				"createdAt",
				"id",
				"providerId",
				"scopes",
				"updatedAt",
				"userId",
			]);
		}

		const before = await accountRows();
		// delete-user is not enabled in the library options: 404 with a session, nothing deleted
		expect((await call("POST", "/delete-user", own, {})).status).toBe(404);
		expect(await accountRows()).toBe(before);
		expect(await users()).toBeGreaterThanOrEqual(2);

		// update-user only edits the session user's own profile fields. `roleId` and `email` are refused (400); `isActive` is `input: false`,
		// so the library skips it silently (a body with only `isActive` is 400 "No fields to update"). It is never stored.
		expect(
			(await call("POST", "/update-user", own, { name: "Renamed" })).status,
		).toBe(200);
		for (const body of [
			{ roleId: "role-admin" },
			{ name: "Renamed", roleId: "role-admin" },
			{ email: "x@example.com" },
			{ isActive: false },
		]) {
			expect((await call("POST", "/update-user", own, body)).status).toBe(400);
		}
		// not asserted: the status of { name, isActive: false } (ignored field, may be 200); only that the row stays active
		await call("POST", "/update-user", own, {
			name: "Renamed",
			isActive: false,
		});
		const row = async (id: string) =>
			db()
				.prepare(
					"SELECT name, role_id, is_active, email FROM user WHERE id = ?",
				)
				.bind(id)
				.first();
		expect(await row("g-own")).toMatchObject({
			name: "Renamed",
			role_id: "role-cashier",
			is_active: 1,
			email: "g-own@example.com",
		});
		expect(await row("g-oth")).toMatchObject({ name: "cashier" });
		expect(await accountRows()).toBe(before);
	});
});
