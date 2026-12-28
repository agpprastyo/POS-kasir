import { env, SELF } from "cloudflare:test";
import { builtinRolePermissions } from "@lokakas/shared";
import { hashPassword } from "better-auth/crypto";
import { expect } from "vitest";

const db = () => (env as Env).DB;

export const PASSWORD = "password123";

type SeedUserOpts = {
	name?: string;
	email?: string;
	roleId?: string;
	isActive?: boolean;
};

const TEST_ROLE_FIXTURES: Record<string, string> = {
	"role-admin": "admin",
	"role-manager": "manager",
	"role-cashier": "cashier",
};

export async function seedUser(
	id: string,
	role: string,
	opts: SeedUserOpts = {},
) {
	const hash = await hashPassword(PASSWORD);
	const now = Date.now();
	const roleId = opts.roleId ?? `role-${role}`;
	const fixtureName = TEST_ROLE_FIXTURES[roleId];
	if (fixtureName) {
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES (?, ?, ?, 0)",
			)
			.bind(
				roleId,
				fixtureName,
				JSON.stringify(builtinRolePermissions[fixtureName] ?? []),
			)
			.run();
	}
	await db()
		.prepare(
			"INSERT INTO user (id, name, email, email_verified, role_id, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?)",
		)
		.bind(
			id,
			opts.name ?? role,
			opts.email ?? `${id}@example.com`,
			roleId,
			opts.isActive === false ? 0 : 1,
			now,
			now,
		)
		.run();
	await db()
		.prepare(
			"INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, ?, 'credential', ?, ?, ?, ?)",
		)
		.bind(`acc-${id}`, id, id, hash, now, now)
		.run();
}

export async function signInCookie(email: string, password = PASSWORD) {
	const res = await SELF.fetch("http://localhost:8787/api/auth/sign-in/email", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Origin: "http://localhost:5173",
		},
		body: JSON.stringify({ email, password }),
	});
	expect(res.status).toBe(200);
	const cookie = res.headers.get("set-cookie");
	expect(cookie).toBeTruthy();
	return cookie?.split(";")[0] ?? "";
}

export async function seedAndSignIn(
	id: string,
	role: string,
	opts: SeedUserOpts = {},
) {
	await seedUser(id, role, opts);
	return signInCookie(opts.email ?? `${id}@example.com`);
}

type SeedProductOpts = {
	name?: string;
	price?: number;
	costPrice?: number;
	stock?: number;
	categoryId?: number;
	deleted?: boolean;
};

export async function seedProduct(id: string, opts: SeedProductOpts = {}) {
	await db()
		.prepare(
			`INSERT INTO products (id, name, price, cost_price, stock, category_id, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ${opts.deleted ? "datetime('now')" : "NULL"})`,
		)
		.bind(
			id,
			opts.name ?? id,
			opts.price ?? 1000,
			opts.costPrice ?? 0,
			opts.stock ?? 0,
			opts.categoryId ?? null,
		)
		.run();
}
