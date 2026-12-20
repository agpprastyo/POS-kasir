#!/usr/bin/env node
/**
 * One-command bootstrap for a Cloudflare environment (#486): D1, KV, R2, ids into
 * api/wrangler.jsonc, remote migrations, Worker secrets. Idempotent: re-run is safe.
 * Usage (from api/): npm run setup -- --env staging|production [--name pos-kasir] [--dry-run]
 * Secrets go only through interactive `wrangler secret put` (stdio inherited): this script
 * never reads, logs or stores a value. --dry-run calls nothing (no Cloudflare, no file write).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs, stripVTControlCharacters } from "node:util";

const API_DIR = fileURLToPath(new URL("..", import.meta.url));
const CONFIG = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
const NAME_RE = /^[a-z0-9]([a-z0-9-]{0,28}[a-z0-9])?$/;
const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX32_RE = /^[0-9a-f]{32}$/;
const ENVS = { staging: "staging", production: "prod" };
const REQUIRED_SECRETS = ["BETTER_AUTH_SECRET", "BACKUP_PASSPHRASE"];
const MIDTRANS_SECRETS = ["MIDTRANS_SERVER_KEY", "MIDTRANS_IS_PRODUCTION"];

export function names(name, env) {
	const s = ENVS[env];
	return {
		db: `${name}-db-${s}`,
		kv: `${name}-kv-${s}`,
		bucket: `${name}-assets-${s}`,
	};
}

// Index of the `}` matching the `{` at `open`; skips strings and comments.
function matchBrace(text, open) {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		const c = text[i];
		if (c === '"') {
			for (i++; i < text.length && text[i] !== '"'; i++)
				if (text[i] === "\\") i++;
		} else if (c === "/" && text[i + 1] === "/") {
			i = text.indexOf("\n", i);
			if (i < 0) break;
		} else if (c === "/" && text[i + 1] === "*") {
			const end = text.indexOf("*/", i);
			if (end < 0) break;
			i = end + 1;
		} else if (c === "{") depth++;
		else if (c === "}" && --depth === 0) return i;
	}
	throw new Error("wrangler.jsonc: unbalanced braces");
}

function envRange(text, env) {
	const env0 = text.search(/"env"\s*:\s*\{/);
	const m =
		env0 < 0 ? null : new RegExp(`"${env}"\\s*:\\s*\\{`).exec(text.slice(env0));
	if (!m) throw new Error(`wrangler.jsonc: no env.${env} block`);
	const open = env0 + m.index + m[0].length - 1;
	return [open, matchBrace(text, open) + 1];
}

function setString(block, key, value) {
	const re = new RegExp(`("${key}"\\s*:\\s*)"[^"]*"`, "g");
	if ((block.match(re) ?? []).length !== 1)
		throw new Error(
			`wrangler.jsonc: expected exactly one "${key}" in the env block`,
		);
	return block.replace(re, (_, k) => `${k}${JSON.stringify(value)}`);
}

export function currentId(text, env, key) {
	const [a, b] = envRange(text, env);
	return new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`).exec(text.slice(a, b))?.[1];
}

const isPlaceholder = (id) => !id || /^[0-]+$/.test(id);

// Only "Worker not deployed yet" means no secrets; any other failure must stop the run.
export function isWorkerMissing(e) {
	// wrangler 4.171 `secret list`: Worker "<name>" (env: <env>) not found.
	return /Worker "[^"]*"(?: \(env: [^)]*\))? not found/.test(
		`${e?.stderr ?? ""}\n${e?.message ?? ""}`,
	);
}

export function listSecrets(w, env) {
	try {
		return JSON.parse(w.capture(["secret", "list", "--env", env])).map(
			(s) => s.name,
		);
	} catch (e) {
		if (isWorkerMissing(e)) return [];
		throw e;
	}
}

const RENAME_HINT = `--name is not pos-kasir. The script only names D1, KV and R2. Rename by hand to match:
  - Worker "name" (every env) in api/, web/ and landing/ wrangler.jsonc
  - web/wrangler.jsonc service bindings (pos-kasir-api, pos-kasir-api-staging)
  - D1 names in .github/workflows/deploy-cloudflare.yml and backup-d1.yml (pos-kasir-db-*)
  - D1 names in api/scripts/create-admin.mjs (dbNames)
  - the seed line in api/README.md
Secrets below go to the Worker named in api/wrangler.jsonc, not to --name.`;

// Touches only the chosen env block; comments and formatting elsewhere stay byte-identical.
export function patchConfig(text, env, { dbName, dbId, kvId, bucket }) {
	const [a, b] = envRange(text, env);
	let block = text.slice(a, b);
	block = setString(block, "database_name", dbName);
	block = setString(block, "database_id", dbId);
	block = setString(block, "id", kvId);
	block = setString(block, "bucket_name", bucket);
	return text.slice(0, a) + block + text.slice(b);
}

export function wranglerRunner(exec = execFileSync) {
	const run = (args, stdio) =>
		exec("npx", ["wrangler", ...args], {
			cwd: API_DIR,
			encoding: "utf8",
			stdio,
		});
	return {
		capture: (args) => run(args, ["ignore", "pipe", "pipe"]),
		inherit: (args) => void run(args, "inherit"),
	};
}

async function askYesNo(question) {
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return /^y/i.test(await rl.question(`${question} [y/N] `));
	} finally {
		rl.close();
	}
}

export async function main(argv, deps = {}) {
	const w = deps.wrangler ?? wranglerRunner();
	const ask = deps.ask ?? askYesNo;
	const log = deps.log ?? console.log;
	const read = deps.read ?? (() => readFileSync(CONFIG, "utf8"));
	const write = deps.write ?? ((t) => writeFileSync(CONFIG, t));

	const { values } = parseArgs({
		args: argv,
		options: {
			name: { type: "string", default: "pos-kasir" },
			env: { type: "string" },
			"dry-run": { type: "boolean", default: false },
		},
		strict: true,
	});
	if (!values.env || !Object.hasOwn(ENVS, values.env))
		throw new Error("--env must be staging or production");
	if (!NAME_RE.test(values.name))
		throw new Error(
			"--name must match [a-z0-9-], 1-30 chars, no leading/trailing dash",
		);
	const env = values.env;
	const n = names(values.name, env);

	log(`Bootstrap env=${env} name=${values.name}`);
	log(`  D1 ${n.db}\n  KV ${n.kv}\n  R2 ${n.bucket}`);
	log(`  write ids into env.${env} of api/wrangler.jsonc`);
	log(`  d1 migrations apply ${n.db} --env ${env} --remote`);
	log(
		`  secrets (interactive): ${REQUIRED_SECRETS.join(", ")}, optional Midtrans`,
	);
	if (values.name !== "pos-kasir") log(`\nWARNING: ${RENAME_HINT}\n`);
	if (values["dry-run"]) {
		log("Dry run: nothing created, no file written.");
		return;
	}

	const d1 = () =>
		JSON.parse(w.capture(["d1", "list", "--json"])).find((x) => x.name === n.db)
			?.uuid;
	let dbId = d1();
	if (!dbId) {
		w.capture(["d1", "create", n.db, "--update-config=false"]);
		dbId = d1();
		log(`created D1 ${n.db}`);
	} else log(`D1 ${n.db} exists`);

	// Adopt the KV namespace already wired in this env (its title is not in the repo).
	const cfg0 = read();
	const oldDb = currentId(cfg0, env, "database_id");
	const oldKv = currentId(cfg0, env, "id");
	const kvFind = () =>
		JSON.parse(w.capture(["kv", "namespace", "list"])).find(
			(x) => x.title === n.kv || x.id === oldKv,
		)?.id;
	let kvId = kvFind();
	if (!kvId) {
		w.capture(["kv", "namespace", "create", n.kv, "--update-config=false"]);
		kvId = kvFind();
		log(`created KV ${n.kv}`);
	} else log(`KV ${kvId === oldKv ? "already wired" : n.kv} exists`);

	const buckets = stripVTControlCharacters(w.capture(["r2", "bucket", "list"]));
	if (new RegExp(`^name:\\s+${n.bucket}\\s*$`, "m").test(buckets))
		log(`R2 ${n.bucket} exists`);
	else {
		w.capture(["r2", "bucket", "create", n.bucket, "--update-config=false"]);
		log(`created R2 ${n.bucket}`);
	}

	if (!UUID_RE.test(dbId ?? "") || !HEX32_RE.test(kvId ?? ""))
		throw new Error(
			"D1/KV id not found right after create (list may lag); wrangler.jsonc not changed. Re-run is safe: existing resources are reused.",
		);
	const before = read();
	for (const [what, old, id] of [
		["D1 database_id", oldDb, dbId],
		["KV id", oldKv, kvId],
	])
		if (!isPlaceholder(old) && old !== id)
			log(`WARNING: replacing ${what} in env.${env}: ${old} -> ${id}`);
	const after = patchConfig(before, env, {
		dbName: n.db,
		dbId,
		kvId,
		bucket: n.bucket,
	});
	if (after !== before) {
		write(after);
		log(
			`updated env.${env} in api/wrangler.jsonc (ids are not secret; commit it)`,
		);
	} else log("api/wrangler.jsonc already up to date");

	w.inherit(["d1", "migrations", "apply", n.db, "--env", env, "--remote"]);

	let set = listSecrets(w, env);
	const wanted = [...REQUIRED_SECRETS];
	if (await ask("Set Midtrans secrets now?")) wanted.push(...MIDTRANS_SECRETS);
	for (const s of wanted) {
		if (set.includes(s)) log(`secret ${s} already set (skipped)`);
		else w.inherit(["secret", "put", s, "--env", env]);
	}

	set = listSecrets(w, env);
	const missing = REQUIRED_SECRETS.filter((s) => !set.includes(s));
	if (missing.length)
		log(
			`\nINCOMPLETE: required secrets still missing: ${missing.join(", ")}. Re-run is safe.`,
		);
	log(
		"If you declined any wrangler prompt, re-run to apply it (safe to repeat).",
	);
	log(`
Finished. Still manual (see docs/infrastructure.md):
  - custom domains / routes in api, web, landing wrangler.jsonc
  - Cloudflare Access, Turnstile widget
  - GitHub secrets CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, BACKUP_PASSPHRASE
  - then run the Deploy to Cloudflare workflow`);
}

// ponytail: calls `npx` directly; Windows needs npx.cmd + shell. Add when a Windows host appears.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	main(process.argv.slice(2)).catch((e) => {
		console.error(e.stderr ? `${e.message}\n${e.stderr}` : e.message);
		process.exit(1);
	});
}
