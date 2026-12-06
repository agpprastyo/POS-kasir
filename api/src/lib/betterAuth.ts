import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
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
		emailAndPassword: {
			enabled: true,
			disableSignUp: true,
		},
		user: {
			additionalFields: {
				role: {
					type: "string",
					required: false,
					defaultValue: "cashier",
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
