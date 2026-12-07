#!/usr/bin/env node
/**
 * Create an admin user in D1 using Better Auth's password hashing.
 * Usage:
 *   node scripts/create-admin.mjs --email admin@example.com --password secret --name "Admin" [--remote] [--env staging|production]
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";

const args = process.argv.slice(2);
function getArg(flag, fallback) {
	const idx = args.indexOf(flag);
	return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const email = getArg("--email", process.env.ADMIN_EMAIL);
const password = getArg("--password", process.env.ADMIN_PASSWORD);
const name = getArg("--name", process.env.ADMIN_NAME ?? "Admin");
const isRemote = args.includes("--remote");
const envName = getArg("--env", undefined);
const dbNames = {
	staging: "pos-kasir-db-staging",
	production: "pos-kasir-db-prod",
};
if (envName && !dbNames[envName]) {
	console.error("--env must be staging or production");
	process.exit(1);
}

if (!email || !password) {
	console.error(
		"Usage: node scripts/create-admin.mjs --email <email> --password <password> [--name <name>] [--remote] [--env staging|production]",
	);
	process.exit(1);
}

const userId = randomUUID();
const accountId = randomUUID();
const passwordHash = await hashPassword(password);
const nowMs = Date.now();

const esc = (v) => String(v).replace(/'/g, "''");
const sql = [
	`INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at) VALUES ('${esc(userId)}', '${esc(name)}', '${esc(email)}', 1, 'admin', 1, ${nowMs}, ${nowMs});`,
	`INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES ('${esc(accountId)}', '${esc(userId)}', 'credential', '${esc(userId)}', '${esc(passwordHash)}', ${nowMs}, ${nowMs});`,
].join("\n");

const targetFlag = isRemote ? "--remote" : "--local";
execFileSync(
	"npx",
	[
		"wrangler",
		"d1",
		"execute",
		envName ? dbNames[envName] : "pos_kasir_db",
		...(envName ? ["--env", envName] : []),
		targetFlag,
		"--command",
		sql,
	],
	{
		stdio: "inherit",
	},
);

console.log(`Admin user created: ${email} (${targetFlag})`);
