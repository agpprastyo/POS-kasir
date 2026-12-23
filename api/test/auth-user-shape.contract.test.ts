/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { authUserKeys } from "@pos-kasir/shared";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { PASSWORD, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const AUTH = "http://localhost:8787/api/auth";
const JSON_ORIGIN = {
	"Content-Type": "application/json",
	Origin: "http://localhost:5173",
};
const expected = [...authUserKeys].sort();

// Top-level keys only: a Better Auth field that vanishes (#609 lost `role`) or an unreviewed one that appears must fail here.
const userKeys = async (res: Response) => {
	expect(res.status).toBe(200);
	const { user } = (await res.json()) as { user: Record<string, unknown> };
	return Object.keys(user).sort();
};

describe("auth response user shape (#610)", () => {
	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("sign-in/email user keys match shared authUserKeys", async () => {
		await seedUser("shape-in", "cashier");
		const res = await SELF.fetch(`${AUTH}/sign-in/email`, {
			method: "POST",
			headers: JSON_ORIGIN,
			body: JSON.stringify({
				email: "shape-in@example.com",
				password: PASSWORD,
			}),
		});
		expect(await userKeys(res)).toEqual(expected);
	});

	it("get-session user keys match shared authUserKeys", async () => {
		await seedUser("shape-gs", "cashier");
		const signIn = await SELF.fetch(`${AUTH}/sign-in/email`, {
			method: "POST",
			headers: JSON_ORIGIN,
			body: JSON.stringify({
				email: "shape-gs@example.com",
				password: PASSWORD,
			}),
		});
		const cookie = signIn.headers.get("set-cookie")?.split(";")[0] ?? "";
		expect(cookie).toBeTruthy();
		const res = await SELF.fetch(`${AUTH}/get-session`, {
			headers: { Cookie: cookie },
		});
		expect(await userKeys(res)).toEqual(expected);
	});

	it("sign-up/email user keys match shared authUserKeys", async () => {
		// first sign-up only (bootstrap super_admin); storage is isolated per test
		const res = await SELF.fetch(`${AUTH}/sign-up/email`, {
			method: "POST",
			headers: JSON_ORIGIN,
			body: JSON.stringify({
				name: "Owner",
				email: "shape-up@example.com",
				password: PASSWORD,
			}),
		});
		expect(await userKeys(res)).toEqual(expected);
	});

	it("sign-in/social (Google id token, JWKS mocked) user keys match shared authUserKeys", async () => {
		const clientId = "shape-client.apps.googleusercontent.com";
		const key = (await crypto.subtle.generateKey(
			{
				name: "RSASSA-PKCS1-v1_5",
				modulusLength: 2048,
				publicExponent: new Uint8Array([1, 0, 1]),
				hash: "SHA-256",
			},
			true,
			["sign", "verify"],
		)) as CryptoKeyPair;
		const jwk = {
			...((await crypto.subtle.exportKey("jwk", key.publicKey)) as object),
			kid: "k",
			alg: "RS256",
			use: "sig",
		};
		// Better Auth fetches Google's signing keys; answer only that URL.
		vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
			const url = String(input instanceof Request ? input.url : input);
			if (url === "https://www.googleapis.com/oauth2/v3/certs") {
				return Response.json({ keys: [jwk] });
			}
			throw new Error(`unexpected fetch ${url}`);
		});
		await seedUser("shape-g", "cashier");
		const b64u = (b: ArrayBuffer | string) =>
			btoa(
				typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b)),
			)
				.replace(/\+/g, "-")
				.replace(/\//g, "_")
				.replace(/=+$/, "");
		const now = Math.floor(Date.now() / 1000);
		const signed = `${b64u(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "k" }))}.${b64u(
			JSON.stringify({
				iss: "https://accounts.google.com",
				aud: clientId,
				sub: "sub-shape-g",
				email: "shape-g@example.com",
				email_verified: true,
				name: "Shape G",
				iat: now - 10,
				exp: now + 3000,
			}),
		)}`;
		const sig = await crypto.subtle.sign(
			"RSASSA-PKCS1-v1_5",
			key.privateKey,
			new TextEncoder().encode(signed),
		);
		const waiting: Promise<unknown>[] = [];
		const res = await worker.fetch(
			new Request(`${AUTH}/sign-in/social`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					provider: "google",
					idToken: { token: `${signed}.${b64u(sig)}` },
				}),
			}),
			{ ...env, GOOGLE_CLIENT_ID: clientId } as never,
			{
				waitUntil: (p: Promise<unknown>) => void waiting.push(p),
				passThroughOnException() {},
			} as never,
		);
		await Promise.all(waiting);
		expect(await userKeys(res)).toEqual(expected);
	});
});
