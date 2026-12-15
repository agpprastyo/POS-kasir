#!/usr/bin/env node
/**
 * Create/promote/demote a super admin in D1 using Better Auth's password hashing (#129).
 * Super admin cannot be demoted or removed via the API; this script (or direct DB
 * access) is the only way to grant or revoke it. Requires the RBAC migration
 * (0007_rbac) to have run so role `role-super-admin` exists.
 * Usage:
 *   node scripts/create-admin.mjs --email admin@example.com --password secret --name "Admin" [--remote] [--env staging|production]
 *   node scripts/create-admin.mjs --promote --email admin@example.com [--remote]
 *   node scripts/create-admin.mjs --demote --email admin@example.com [--remote]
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
const promote = args.includes("--promote");
const demote = args.includes("--demote");
if (promote && demote) {
	console.error("--promote and --demote are mutually exclusive");
	process.exit(1);
}
const envName = getArg("--env", undefined);
const dbNames = {
	staging: "pos-kasir-db-staging",
	production: "pos-kasir-db-prod",
};
if (envName && !dbNames[envName]) {
	console.error("--env must be staging or production");
	process.exit(1);
}

if (!email || (!password && !promote && !demote)) {
	console.error(
		"Usage: node scripts/create-admin.mjs --email <email> [--password <password> | --promote | --demote] [--name <name>] [--remote] [--env staging|production]",
	);
	process.exit(1);
}

const esc = (v) => String(v).replace(/'/g, "''");
const nowMs = Date.now();
let sql;
let doneMessage;
if (promote || demote) {
	const [roleName, roleId] = promote
		? ["super_admin", "role-super-admin"]
		: ["cashier", "role-cashier"];
	sql = `UPDATE user SET role = '${roleName}', role_id = '${roleId}', updated_at = ${nowMs} WHERE email = '${esc(email)}';`;
	doneMessage = `User ${email} ${promote ? "promoted to super admin" : "demoted to cashier"}`;
} else {
	const userId = randomUUID();
	const accountId = randomUUID();
	const passwordHash = await hashPassword(password);
	sql = [
		`INSERT INTO user (id, name, email, email_verified, role, role_id, is_active, created_at, updated_at) VALUES ('${esc(userId)}', '${esc(name)}', '${esc(email)}', 1, 'super_admin', 'role-super-admin', 1, ${nowMs}, ${nowMs});`,
		`INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES ('${esc(accountId)}', '${esc(userId)}', 'credential', '${esc(userId)}', '${esc(passwordHash)}', ${nowMs}, ${nowMs});`,
	].join("\n");
	doneMessage = `Super admin user created: ${email}`;
}

const targetFlag = isRemote ? "--remote" : "--local";
try {
	const out = execFileSync(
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
		{ encoding: "utf8" },
	);
	console.log(out.trim());
	if (promote || demote) {
		// wrangler prints per-statement JSON with meta.changes; 0 = email matched no row.
		const changes = [...out.matchAll(/"changes"\s*:\s*(\d+)/g)].map((m) =>
			Number(m[1]),
		);
		if (changes.length > 0 && changes.every((c) => c === 0)) {
			console.error(`No user found with email ${email}; nothing was changed.`);
			process.exit(1);
		}
	}
} catch (e) {
	if (e?.stdout) console.log(String(e.stdout).trim());
	console.error(
		"Failed. If the email already exists, use --promote; if role-super-admin is missing, run the D1 migrations first.",
	);
	process.exit(1);
}

console.log(`${doneMessage} (${targetFlag})`);
