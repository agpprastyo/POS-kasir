/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { PASSWORD, seedAndSignIn, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const BASE = "http://localhost:8787";
const ORIGIN = "http://localhost:5173";

const signIn = (email: string, headers: Record<string, string> = {}) =>
	SELF.fetch(`${BASE}/api/auth/sign-in/email`, {
		method: "POST",
		headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers },
		body: JSON.stringify({ email, password: PASSWORD }),
	});

async function signInBearer(email: string) {
	const res = await signIn(email);
	expect(res.status).toBe(200);
	const token = res.headers.get("set-auth-token");
	expect(token).toBeTruthy();
	return token as string;
}

const get = (path: string, auth?: string) =>
	SELF.fetch(`${BASE}${path}`, {
		headers: auth ? { Authorization: auth } : {},
	});

describe("bearer auth (#507)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	});

	// PNTC: AUTH-P23
	it("AUTH-P23 bearer token from sign-in authenticates a protected route", async () => {
		await seedUser("b-cash", "cashier");
		const token = await signInBearer("b-cash@example.com");
		const res = await get("/api/v1/products", `Bearer ${token}`);
		expect(res.status).toBe(200);
		// scheme is case-insensitive per RFC 7235
		expect((await get("/api/v1/products", `bearer ${token}`)).status).toBe(200);
	});

	// PNTC: AUTH-P24
	it("AUTH-P24 cookie auth still works; set-auth-token only on session-creating responses", async () => {
		const cookie = await seedAndSignIn("b-cookie", "cashier");
		const res = await SELF.fetch(`${BASE}/api/v1/products`, {
			headers: { Cookie: cookie },
		});
		expect(res.status).toBe(200);
		expect(res.headers.get("set-auth-token")).toBeNull();

		const session = await SELF.fetch(`${BASE}/api/auth/get-session`, {
			headers: { Cookie: cookie },
		});
		expect(session.status).toBe(200);
		expect(session.headers.get("set-auth-token")).toBeNull();

		const wrong = await SELF.fetch(`${BASE}/api/auth/sign-in/email`, {
			method: "POST",
			headers: { "Content-Type": "application/json", Origin: ORIGIN },
			body: JSON.stringify({ email: "b-cookie@example.com", password: "x" }),
		});
		expect(wrong.status).toBe(401);
		expect(wrong.headers.get("set-auth-token")).toBeNull();
	});

	// PNTC: AUTH-N40
	it("AUTH-N40 missing, malformed, tampered or unknown bearer token is 401", async () => {
		await seedUser("b-neg", "cashier");
		const token = await signInBearer("b-neg@example.com");
		const [raw, sig = ""] = token.split(".");
		const bad = [
			undefined,
			"Bearer",
			"Bearer ",
			"Bearer garbage",
			`Bearer ${raw}.${sig.slice(0, -2)}AA`,
			`Bearer ${token}x`,
			`Basic ${token}`,
			token,
		];
		for (const auth of bad) {
			expect((await get("/api/v1/products", auth)).status, `${auth}`).toBe(401);
		}
	});

	// PNTC: AUTH-N41
	it("AUTH-N41 bearer token is dead after sign-out and after expiry", async () => {
		await seedUser("b-out", "cashier");
		const token = await signInBearer("b-out@example.com");
		expect((await get("/api/v1/products", `Bearer ${token}`)).status).toBe(200);

		const out = await SELF.fetch(`${BASE}/api/auth/sign-out`, {
			method: "POST",
			headers: { Authorization: `Bearer ${token}`, Origin: ORIGIN },
		});
		expect(out.status).toBe(200);
		expect((await get("/api/v1/products", `Bearer ${token}`)).status).toBe(401);

		const token2 = await signInBearer("b-out@example.com");
		expect((await get("/api/v1/products", `Bearer ${token2}`)).status).toBe(
			200,
		);
		await db()
			.prepare("UPDATE session SET expires_at = ? WHERE user_id = 'b-out'")
			.bind(Date.now() - 1000)
			.run();
		expect((await get("/api/v1/products", `Bearer ${token2}`)).status).toBe(
			401,
		);
	});

	// PNTC: AUTH-N42
	it("AUTH-N42 bearer session gets the same permission and active checks as a cookie session", async () => {
		await seedUser("b-super", "super_admin", { roleId: "role-super-admin" });
		await seedUser("b-low", "cashier");
		await seedUser("b-off", "cashier", { isActive: false });
		const superToken = await signInBearer("b-super@example.com");
		const lowToken = await signInBearer("b-low@example.com");
		const offToken = await signInBearer("b-off@example.com");

		expect((await get("/api/v1/roles", `Bearer ${superToken}`)).status).toBe(
			200,
		);
		expect((await get("/api/v1/roles", `Bearer ${lowToken}`)).status).toBe(403);
		expect((await get("/api/v1/products", `Bearer ${lowToken}`)).status).toBe(
			200,
		);
		expect((await get("/api/v1/products", `Bearer ${offToken}`)).status).toBe(
			403,
		);
		// permissions are read fresh from the role row, not from the token
		await db()
			.prepare(
				"UPDATE user SET role_id = 'role-super-admin' WHERE id = 'b-low'",
			)
			.run();
		expect((await get("/api/v1/roles", `Bearer ${lowToken}`)).status).toBe(200);
	});

	// PNTC: AUTH-N43
	it("AUTH-N43 an Authorization header does not bypass loginGuard on sign-in", async () => {
		await seedUser("b-guard", "cashier");
		const token = await signInBearer("b-guard@example.com");
		const e = {
			...env,
			LOGIN_LIMITER: { limit: async () => ({ success: false }) },
		};
		const res = await worker.fetch(
			new Request(`${BASE}/api/auth/sign-in/email`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: ORIGIN,
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					email: "b-guard@example.com",
					password: PASSWORD,
				}),
			}),
			e as never,
			{ waitUntil() {}, passThroughOnException() {} } as never,
		);
		expect(res.status).toBe(429);
		expect(res.headers.get("set-auth-token")).toBeNull();

		const turnstile = await worker.fetch(
			new Request(`${BASE}/api/auth/sign-in/email`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: ORIGIN,
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({
					email: "b-guard@example.com",
					password: PASSWORD,
				}),
			}),
			{ ...env, TURNSTILE_SECRET: "s" } as never,
			{ waitUntil() {}, passThroughOnException() {} } as never,
		);
		expect(turnstile.status).toBe(403);
		expect(turnstile.headers.get("set-auth-token")).toBeNull();
	});

	// PNTC: AUTH-N45
	it("AUTH-N45 raw unsigned DB session token is rejected; signed set-auth-token value works", async () => {
		await seedUser("b-raw", "cashier");
		const signed = await signInBearer("b-raw@example.com");
		const row = await db()
			.prepare("SELECT token FROM session WHERE user_id = 'b-raw'")
			.first<{ token: string }>();
		const raw = row?.token as string;
		expect(raw).toBeTruthy();
		expect(raw).not.toContain(".");
		expect(signed).not.toBe(raw);
		expect((await get("/api/v1/products", `Bearer ${raw}`)).status).toBe(401);
		expect((await get("/api/v1/products", `Bearer ${signed}`)).status).toBe(
			200,
		);
	});

	// PNTC: AUTH-N47
	it("AUTH-N47 token signed with a different secret is rejected; same forgery with the real secret works", async () => {
		await seedUser("b-forge", "cashier");
		const signed = await signInBearer("b-forge@example.com");
		const raw = decodeURIComponent(signed).split(".")[0];
		const forge = async (secret: string) => {
			const key = await crypto.subtle.importKey(
				"raw",
				new TextEncoder().encode(secret),
				{ name: "HMAC", hash: "SHA-256" },
				false,
				["sign"],
			);
			const mac = await crypto.subtle.sign(
				"HMAC",
				key,
				new TextEncoder().encode(raw),
			);
			const b64 = btoa(String.fromCharCode(...new Uint8Array(mac)));
			return encodeURIComponent(`${raw}.${b64}`);
		};
		// control: the forgery helper itself produces a valid token when given the real secret
		expect(
			(
				await get(
					"/api/v1/products",
					`Bearer ${await forge((env as { BETTER_AUTH_SECRET?: string }).BETTER_AUTH_SECRET as string)}`,
				)
			).status,
		).toBe(200);
		const foreign = await forge("another-secret-key-that-is-not-the-real-one");
		expect((await get("/api/v1/products", `Bearer ${foreign}`)).status).toBe(
			401,
		);
	});

	// PNTC: AUTH-N48
	it("AUTH-N48 URL-encoded raw DB session token is rejected", async () => {
		await seedUser("b-enc", "cashier");
		await signInBearer("b-enc@example.com");
		const row = await db()
			.prepare("SELECT token FROM session WHERE user_id = 'b-enc'")
			.first<{ token: string }>();
		const raw = row?.token as string;
		expect(raw).toBeTruthy();
		for (const t of [
			encodeURIComponent(raw),
			`${raw}%2E`,
			`${raw}%2Efake`,
			encodeURIComponent(`${raw}.`),
		]) {
			expect((await get("/api/v1/products", `Bearer ${t}`)).status, t).toBe(
				401,
			);
		}
	});

	// PNTC: AUTH-N49
	it("AUTH-N49 extra or empty dot segments are rejected", async () => {
		await seedUser("b-dots", "cashier");
		const signed = await signInBearer("b-dots@example.com");
		const [raw, sig = ""] = decodeURIComponent(signed).split(".");
		const enc = encodeURIComponent;
		for (const t of [
			`a.b.${enc(sig)}`,
			`${raw}.`,
			`${raw}.x.${enc(sig)}`,
			`x.${raw}.${enc(sig)}`,
			`${signed}.`,
			`${signed}.extra`,
		]) {
			expect((await get("/api/v1/products", `Bearer ${t}`)).status, t).toBe(
				401,
			);
		}
	});

	// PNTC: AUTH-N46
	it("AUTH-N46 set-auth-token is sent on sign-in but not exposed cross-origin; get-session with bearer keeps the token", async () => {
		await seedUser("b-hdr", "cashier");
		const res = await signIn("b-hdr@example.com");
		const token = res.headers.get("set-auth-token") as string;
		expect(token).toBeTruthy();
		// Hono cors overwrites the plugin's Access-Control-Expose-Headers: browsers cannot read the token (native clients are not subject to CORS).
		expect(res.headers.get("access-control-expose-headers")).toBe(
			"Retry-After",
		);

		const session = await SELF.fetch(`${BASE}/api/auth/get-session`, {
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(session.status).toBe(200);
		expect(session.headers.get("set-auth-token")).toBeNull();

		// Session older than updateAge (1 of 7 days) is refreshed by get-session: the cookie is re-set, so the header comes back with the same token.
		await db()
			.prepare("UPDATE session SET expires_at = ? WHERE user_id = 'b-hdr'")
			.bind(Date.now() + 5 * 86_400_000)
			.run();
		const refreshed = await SELF.fetch(`${BASE}/api/auth/get-session`, {
			headers: { Authorization: `Bearer ${token}` },
		});
		expect(refreshed.status).toBe(200);
		expect(refreshed.headers.get("set-auth-token")).toBe(token);
		expect((await get("/api/v1/products", `Bearer ${token}`)).status).toBe(200);
	});

	// PNTC: AUTH-N44
	it("AUTH-N44 CORS preflight still allows Authorization with credentials", async () => {
		const res = await SELF.fetch(`${BASE}/api/v1/products`, {
			method: "OPTIONS",
			headers: {
				Origin: ORIGIN,
				"Access-Control-Request-Method": "GET",
				"Access-Control-Request-Headers": "authorization",
			},
		});
		expect(res.headers.get("access-control-allow-headers")).toContain(
			"Authorization",
		);
		expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
		expect(res.headers.get("access-control-allow-credentials")).toBe("true");
	});
});
