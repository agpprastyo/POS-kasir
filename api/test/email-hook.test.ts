/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/embed";
import { PASSWORD, seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const waiting: Promise<unknown>[] = [];
const ctx = {
	waitUntil: (p: Promise<unknown>) => {
		waiting.push(p);
	},
	passThroughOnException() {},
} as never;

const reset = async (
	app: ReturnType<typeof createApp>,
	email: string,
	execCtx: unknown = ctx,
) => {
	const res = await app.fetch(
		new Request("http://localhost:8787/api/auth/request-password-reset", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				email,
				redirectTo: "http://localhost:5173/reset",
			}),
		}),
		env as never,
		execCtx as never,
	);
	await Promise.all(waiting.splice(0));
	return res;
};

describe("createApp({ sendEmail }) (#664)", () => {
	beforeAll(async () => {
		await applyD1Migrations(
			(env as TestEnv).DB,
			(env as TestEnv).TEST_MIGRATIONS,
		);
		await seedUser("mail-u1", "cashier", { name: "Budi" });
	});

	// PNTC: MAIL-P01
	it("MAIL-P01 password reset request calls the injected sender with an Indonesian reset link", async () => {
		const sendEmail = vi.fn(async () => {});
		const res = await reset(createApp({ sendEmail }), "mail-u1@example.com");
		expect(res.status).toBe(200);
		expect(sendEmail).toHaveBeenCalledOnce();
		const [msg] = sendEmail.mock.calls[0] as unknown as [
			{ to: string; subject: string; text: string; html?: string },
		];
		expect(msg.to).toBe("mail-u1@example.com");
		expect(msg.subject).toContain("kata sandi");
		expect(msg.text).toContain("Halo Budi");
		expect(msg.text).toMatch(
			/http:\/\/localhost:8787\/api\/auth\/reset-password\/\w+/,
		);
		expect(msg.html).toMatch(
			/href="http:\/\/localhost:8787\/api\/auth\/reset-password\/\w+/,
		);
	});

	// PNTC: MAIL-N01
	it("MAIL-N01 unknown email: same answer, sender not called", async () => {
		const sendEmail = vi.fn(async () => {});
		const res = await reset(createApp({ sendEmail }), "nobody@example.com");
		expect(res.status).toBe(200);
		expect(sendEmail).not.toHaveBeenCalled();
	});

	// PNTC: MAIL-N02
	it("MAIL-N02 no sender injected: reset stays disabled, nothing crashes", async () => {
		const res = await reset(createApp(), "mail-u1@example.com");
		expect(res.status).toBe(400);
		expect(((await res.json()) as { code?: string }).code).toBe(
			"RESET_PASSWORD_DISABLED",
		);
	});

	// PNTC: MAIL-N03
	it("MAIL-N03 a throwing sender does not fail the request or leak the link", async () => {
		const err = vi.spyOn(console, "error").mockImplementation(() => {});
		const sendEmail = vi.fn(async () => {
			throw new Error("resend down mail-u1@example.com");
		});
		const res = await reset(createApp({ sendEmail }), "mail-u1@example.com");
		expect(res.status).toBe(200);
		expect(sendEmail).toHaveBeenCalledOnce();
		const logged = err.mock.calls.map((c) => String(c[0])).join("\n");
		err.mockRestore();
		expect(logged).toContain("email send failed");
		expect(logged).not.toContain("mail-u1@example.com");
		expect(logged).not.toContain("reset-password/");
	});

	it("no ExecutionContext (app.request): sender still safe", async () => {
		const sendEmail = vi.fn(async () => {});
		const res = await createApp({ sendEmail }).request(
			"/api/auth/request-password-reset",
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: "mail-u1@example.com" }),
			},
			env as never,
		);
		expect(res.status).toBe(200);
	});

	// PNTC: MAIL-N04
	it("MAIL-N04 requireEmailVerification blocks unverified sign-in only with the option and a sender", async () => {
		await seedUser("mail-u2", "cashier");
		await (env as Env).DB.prepare(
			"UPDATE user SET email_verified = 0 WHERE id = 'mail-u2'",
		).run();
		const signIn = async (app: ReturnType<typeof createApp>) => {
			const res = await app.fetch(
				new Request("http://localhost:8787/api/auth/sign-in/email", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						email: "mail-u2@example.com",
						password: PASSWORD,
					}),
				}),
				env as never,
				ctx,
			);
			await Promise.all(waiting.splice(0));
			return res.status;
		};
		const sendEmail = async () => {};
		expect(await signIn(createApp())).toBe(200);
		expect(await signIn(createApp({ sendEmail }))).toBe(200);
		expect(await signIn(createApp({ requireEmailVerification: true }))).toBe(
			200,
		);
		expect(
			await signIn(createApp({ sendEmail, requireEmailVerification: true })),
		).toBe(403);
	});
});
