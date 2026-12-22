/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const BASE = "http://localhost:8787";
let waiting: Promise<unknown>[] = [];
const ctx = {
	waitUntil: (p: Promise<unknown>) => {
		waiting.push(p);
	},
	passThroughOnException() {},
} as never;

const post = async (
	path: string,
	headers: Record<string, string>,
	body: unknown = { provider: "google", idToken: { token: "garbage" } },
) => {
	const res = await worker.fetch(
		new Request(`${BASE}${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json", ...headers },
			body: JSON.stringify(body),
		}),
		{ ...env, GOOGLE_CLIENT_ID: "cid.apps.googleusercontent.com" } as never,
		ctx,
	);
	await Promise.all(waiting);
	waiting = [];
	return res;
};
const social = (headers: Record<string, string>) =>
	post("/api/auth/sign-in/social", headers);
const code = async (res: Response) =>
	((await res.json()) as { code?: string }).code;

describe("originless native sign-in/social (#554)", () => {
	beforeAll(async () => {
		await applyD1Migrations(
			(env as TestEnv).DB,
			(env as TestEnv).TEST_MIGRATIONS,
		);
	});

	it("AUTH-P30 no Origin + stale session cookie is not rejected with MISSING_OR_NULL_ORIGIN", async () => {
		const res = await social({ Cookie: "better-auth.session_token=stale" });
		// reaches ID-token verification (garbage token): 401, not the origin 403
		expect(res.status).toBe(401);
		expect(await code(res)).not.toBe("MISSING_OR_NULL_ORIGIN");
	});

	it("AUTH-N68 web requests keep the origin/CSRF check", async () => {
		const cookie = { Cookie: "better-auth.session_token=stale" };
		for (const [h, want] of [
			[{ Origin: "https://evil.example.com" }, "INVALID_ORIGIN"],
			[{ Origin: "null" }, "MISSING_OR_NULL_ORIGIN"],
			[{ Referer: "https://evil.example.com/x" }, "INVALID_ORIGIN"],
			[{ "Sec-Fetch-Site": "cross-site" }, "MISSING_OR_NULL_ORIGIN"],
			[{ "Sec-Fetch-Site": "same-origin" }, "MISSING_OR_NULL_ORIGIN"],
			[{ "Sec-Fetch-Mode": "cors" }, "MISSING_OR_NULL_ORIGIN"],
			[{ "Sec-Fetch-Dest": "empty" }, "MISSING_OR_NULL_ORIGIN"],
		] as const) {
			const res = await social({ ...cookie, ...h });
			expect(res.status, JSON.stringify(h)).toBe(403);
			expect(await code(res), JSON.stringify(h)).toBe(want);
		}
	});

	it("AUTH-N70 trailing slash on the social path is not the bypass", async () => {
		const res = await post("/api/auth/sign-in/social/", {
			Cookie: "better-auth.session_token=stale",
		});
		// cookie kept, so no bypass; Better Auth does not route the slash path
		expect(res.status).toBe(404);
	});

	it("AUTH-N69 originless + cookie stays rejected on other POST routes", async () => {
		const res = await post(
			"/api/auth/sign-in/email",
			{ Cookie: "better-auth.session_token=stale" },
			{ email: "a@example.com", password: "x" },
		);
		expect(res.status).toBe(403);
		expect(await code(res)).toBe("MISSING_OR_NULL_ORIGIN");
	});
});
