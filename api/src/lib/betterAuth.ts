import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import { createDb, schema } from "../db";
import type { WorkerEnv } from "../types";

export function createAuth(env: WorkerEnv) {
	const db = createDb(env.DB);
	const trustedOrigins = env.CORS_ORIGIN
		? env.CORS_ORIGIN.split(",")
				.map((o) => o.trim())
				.filter((o) => o && o !== "*")
		: [];

	const isHttps =
		env.BETTER_AUTH_URL?.startsWith("https://") ||
		trustedOrigins.some((o) => o.startsWith("https://"));

	return betterAuth({
		database: drizzleAdapter(db, {
			provider: "sqlite",
			schema,
		}),
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL ?? "http://localhost:8787",
		basePath: "/api/auth",
		trustedOrigins,
		// Native clients: sign-in answers with `set-auth-token`; `Authorization: Bearer <token>` is then resolved to the same session as the cookie.
		plugins: [bearer({ requireSignature: true })],
		// Google ID-token sign-in for native clients (#520). Off while GOOGLE_CLIENT_ID is unset.
		// No clientSecret: the ID-token path only checks signature, iss, aud, exp (max age 1h).
		...(env.GOOGLE_CLIENT_ID
			? {
					socialProviders: {
						google: {
							clientId: env.GOOGLE_CLIENT_ID,
							// Existing users only (admin creates users). Unlike disableImplicitSignUp, requestSignUp cannot override it.
							disableSignUp: true,
						},
					},
					// Link only when Google says email_verified (no trustedProviders) and the local email is verified (library default, pinned).
					account: {
						accountLinking: { enabled: true, requireLocalEmailVerified: true },
					},
				}
			: {}),
		...(isHttps
			? {
					advanced: {
						defaultCookieAttributes: {
							sameSite: "none",
							secure: true,
						},
					},
				}
			: {}),
		// Public sign-up stays enabled here; the /api/auth handler in index.ts
		// rejects it once any user exists (first user becomes super_admin, #129).
		emailAndPassword: {
			enabled: true,
		},
		user: {
			// Runs for every Google sign-in and link (the only OAuth provider), before any session or account row is written.
			validateUserInfo: async ({ user, source }) => {
				if (source.oauth?.providerId !== "google") return;
				const verified = source.oauth.profile?.email_verified;
				if (verified !== true && verified !== "true") {
					return { error: "email_not_verified" };
				}
				if (typeof user.id !== "string") return;
				const [row] = await db
					.select({ isActive: schema.user.isActive })
					.from(schema.user)
					.where(eq(schema.user.id, user.id))
					.limit(1);
				if (row && !row.isActive) return { error: "account_deactivated" };
				// One Google identity per user: a second `sub` with the same email (recycled address) must not attach to a linked user.
				if (source.action === "link-account") {
					const [linked] = await db
						.select({ id: schema.account.id })
						.from(schema.account)
						.where(
							and(
								eq(schema.account.userId, user.id),
								eq(schema.account.providerId, "google"),
							),
						)
						.limit(1);
					if (linked) return { error: "google_already_linked" };
				}
			},
			additionalFields: {
				role: {
					type: "string",
					required: false,
					defaultValue: "cashier",
					input: false,
				},
				roleId: {
					type: "string",
					required: false,
					defaultValue: "role-cashier",
					input: false,
				},
				isActive: {
					type: "boolean",
					required: false,
					defaultValue: true,
					input: false,
				},
			},
		},
	});
}
