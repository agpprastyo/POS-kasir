import { permissions } from "@lokakas/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, twoFactor } from "better-auth/plugins";
import { and, eq } from "drizzle-orm";
import { createDb, schema } from "../db";
import type { WorkerEnv } from "../types";
import {
	resetPasswordEmail,
	type SendEmail,
	verifyEmailEmail,
} from "./emailTemplates";
import { provisionUserWorkspace } from "./workspace";

// Better Auth routes that stay unreachable behind /api/auth (index.ts answers 404). Once a social provider exists they would let a
// signed-in user link/unlink/refresh provider accounts, and /link-social skips `validateUserInfo`. "/callback/*" is the redirect flow we never use.
export const BLOCKED_AUTH_PATHS = [
	"/link-social",
	"/unlink-account",
	"/get-access-token",
	"/refresh-token",
	"/account-info",
];
export const BLOCKED_AUTH_PREFIX = "/callback/";

export interface AuthMail {
	sendEmail: SendEmail;
	/** Runs the send after the response (no timing signal for unknown emails). Unset = awaited. */
	waitUntil?: (p: Promise<unknown>) => void;
	/** Unverified emails cannot sign in. Default false. */
	requireEmailVerification?: boolean;
}

export function createAuth(env: WorkerEnv, mail?: AuthMail) {
	// A failing host sender never fails the auth request and never logs the address, token or URL.
	const send = (kind: string, msg: Parameters<SendEmail>[0]) =>
		(mail as AuthMail).sendEmail(msg).catch((e: unknown) => {
			console.error(
				JSON.stringify({
					level: "error",
					msg: "email send failed",
					kind,
					name: e instanceof Error ? e.name : typeof e,
				}),
			);
		});
	const appName = env.APP_NAME ?? "LokaKas";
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
		plugins: [
			bearer({ requireSignature: true }),
			twoFactor({
				issuer: appName,
				backupCodeOptions: { storeBackupCodes: "encrypted" },
			}),
		],
		// Google ID-token sign-in for native clients (#520). Off while GOOGLE_CLIENT_ID is unset.
		// No clientSecret: the ID-token path only checks signature, iss, aud, exp (max age 1h).
		...(env.GOOGLE_CLIENT_ID
			? {
					socialProviders: {
						google: {
							clientId: env.GOOGLE_CLIENT_ID,
							// Existing users only by default (#520). Set ALLOW_WORKSPACE_SIGNUP=true to allow new users (#544).
							disableSignUp: env.ALLOW_WORKSPACE_SIGNUP !== "true",
						},
					},
					// Link only when Google says email_verified (no trustedProviders) and the local email is verified (library default, pinned).
					account: {
						accountLinking: { enabled: true, requireLocalEmailVerified: true },
						// Do not rewrite id_token/access_token on every sign-in (see databaseHooks below for the first write).
						updateAccountOnSignIn: false,
					},
				}
			: {}),
		// Strip raw Google tokens on create, and optionally provision a workspace for newly created users (#544).
		...(env.GOOGLE_CLIENT_ID || env.ALLOW_WORKSPACE_SIGNUP === "true"
			? {
					databaseHooks: {
						...(env.GOOGLE_CLIENT_ID
							? {
									account: {
										create: {
											before: async () => ({
												data: {
													idToken: null,
													accessToken: null,
													refreshToken: null,
												},
											}),
										},
									},
								}
							: {}),
						...(env.ALLOW_WORKSPACE_SIGNUP === "true"
							? {
									user: {
										create: {
											after: async (createdUser) => {
												await provisionUserWorkspace(
													env.DB,
													{
														id: createdUser.id,
														name: createdUser.name,
														email: createdUser.email,
													},
													permissions,
												);
											},
										},
									},
								}
							: {}),
					},
				}
			: {}),
		...(isHttps || mail?.waitUntil
			? {
					advanced: {
						...(isHttps
							? {
									defaultCookieAttributes: {
										sameSite: "none" as const,
										secure: true,
									},
								}
							: {}),
						...(mail?.waitUntil
							? { backgroundTasks: { handler: mail.waitUntil } }
							: {}),
					},
				}
			: {}),
		// Host-injected sender (createApp({ sendEmail })). Unset = no reset/verification email, as before.
		// requireEmailVerification is off unless the host asks (it locks out unverified users); sendOnSignUp stays unset.
		...(mail
			? {
					emailVerification: {
						sendVerificationEmail: async ({
							user,
							url,
						}: {
							user: { email: string; name: string };
							url: string;
						}) =>
							send(
								"verify",
								verifyEmailEmail(appName, user.email, user.name, url),
							),
					},
				}
			: {}),
		// Public sign-up stays enabled here; the /api/auth handler in index.ts
		// rejects it once any user exists (first user becomes super_admin, #129).
		emailAndPassword: {
			enabled: true,
			...(mail?.requireEmailVerification
				? { requireEmailVerification: true }
				: {}),
			...(mail
				? {
						revokeSessionsOnPasswordReset: true,
						sendResetPassword: async ({
							user,
							url,
						}: {
							user: { email: string; name: string };
							url: string;
						}) =>
							send(
								"reset",
								resetPasswordEmail(appName, user.email, user.name, url),
							),
					}
				: {}),
		},
		session: {
			additionalFields: {
				// Stored choice from POST /workspaces/switch; app.ts resolves it for get-session (#540).
				activeWorkspaceId: { type: "string", required: false, input: false },
			},
		},
		user: {
			// Runs on POST /sign-in/social (the only social route index.ts lets through; /link-social is blocked because it skips this hook), before any session or account row is written.
			validateUserInfo: async ({ user, source }) => {
				if (source.oauth?.providerId !== "google") return;
				const verified = source.oauth.profile?.email_verified;
				if (verified !== true && verified !== "true") {
					return { error: "email_not_verified" };
				}
				if (typeof user.id !== "string") return;
				const [row] = await db
					.select({
						isActive: schema.user.isActive,
						twoFactorEnabled: schema.user.twoFactorEnabled,
					})
					.from(schema.user)
					.where(eq(schema.user.id, user.id))
					.limit(1);
				if (row && !row.isActive) return { error: "account_deactivated" };
				if (row?.twoFactorEnabled) return { error: "two_factor_required" };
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
