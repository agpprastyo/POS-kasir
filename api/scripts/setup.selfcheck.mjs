#!/usr/bin/env node
// Self-check for setup.mjs (#486): mocked wrangler, no Cloudflare. Run: npm run setup:check
// Not named *.test.* on purpose: vitest here runs in the Workers pool, not Node.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { currentKvId, main, names, patchConfig } from "./setup.mjs";

const real = readFileSync(
	new URL("../wrangler.jsonc", import.meta.url),
	"utf8",
);
const DB = "11111111-2222-3333-4444-555555555555";
const KV = "a".repeat(32);

function mock({ existing = false } = {}) {
	const calls = [];
	const state = { db: existing, kv: existing, r2: existing };
	const n = names("acme", "staging");
	return {
		calls,
		wrangler: {
			capture(args) {
				calls.push(["capture", ...args]);
				const k = args.slice(0, 2).join(" ");
				if (k === "d1 list")
					return JSON.stringify(state.db ? [{ name: n.db, uuid: DB }] : []);
				if (k === "d1 create") {
					state.db = true;
					return "";
				}
				if (k === "kv namespace") {
					if (args[2] === "create") {
						state.kv = true;
						return "";
					}
					return JSON.stringify(state.kv ? [{ title: n.kv, id: KV }] : []);
				}
				if (k === "r2 bucket") {
					if (args[2] === "create") {
						state.r2 = true;
						return "";
					}
					return state.r2
						? `Listing buckets...\nname:           ${n.bucket}\ncreation_date:  x\n`
						: "Listing buckets...\n";
				}
				if (k === "secret list")
					return JSON.stringify([
						{ name: "BETTER_AUTH_SECRET", type: "secret_text" },
					]);
				throw new Error(`unexpected capture ${args.join(" ")}`);
			},
			inherit: (args) => calls.push(["inherit", ...args]),
		},
	};
}

async function run(argv, m, cfg = { text: real }) {
	await main(argv, {
		wrangler: m.wrangler,
		ask: async () => false,
		log: () => {},
		read: () => cfg.text,
		write: (t) => {
			cfg.text = t;
		},
	});
	return cfg.text;
}

// dry-run: no wrangler call, no write
let m = mock();
const cfg0 = { text: real };
await run(["--env", "staging", "--name", "acme", "--dry-run"], m, cfg0);
assert.equal(m.calls.length, 0);
assert.equal(cfg0.text, real);

// validation: bad --env / --name never reach wrangler
for (const bad of [
	["--env", "dev"],
	["--env", "staging", "--name", "a;rm -rf"],
	["--env", "staging", "--name", "-x"],
	["--env", "staging", "--name", "A"],
	["--env", "staging", "--name", "$(id)"],
	["--env", "staging", "--bogus"],
]) {
	m = mock();
	await assert.rejects(run(bad, m));
	assert.equal(m.calls.length, 0, bad.join(" "));
}

// real run on a fresh account: creates, patches only env.staging, secrets interactive
m = mock();
const out = await run(["--env", "staging", "--name", "acme"], m);
const prefix = (t, s) => t.slice(0, t.indexOf(s));
assert.ok(
	m.calls.some(
		(c) =>
			c.join(" ") === "capture d1 create acme-db-staging --update-config=false",
	),
);
assert.ok(
	m.calls.some(
		(c) =>
			c.join(" ") ===
			"inherit d1 migrations apply acme-db-staging --env staging --remote",
	),
);
assert.ok(
	m.calls.some(
		(c) => c.join(" ") === "inherit secret put BACKUP_PASSPHRASE --env staging",
	),
);
assert.ok(
	!m.calls.some((c) => c.join(" ").includes("secret put BETTER_AUTH_SECRET")),
	"already set: skipped",
);
assert.ok(
	!m.calls.some((c) => c.join(" ").includes("MIDTRANS")),
	"optional, declined",
);
for (const c of m.calls.filter((c) => c.includes("put")))
	assert.equal(c[0], "inherit"); // stdio never piped
assert.ok(
	out.includes(`"database_id": "${DB}"`) && out.includes(`"id": "${KV}"`),
);
assert.ok(out.includes('"bucket_name": "acme-assets-staging"'));
// only the staging block differs: production block and everything before env is byte-identical
assert.equal(prefix(out, '"staging"'), prefix(real, '"staging"'));
assert.equal(
	out.slice(out.indexOf('"production"')),
	real.slice(real.indexOf('"production"')),
);
assert.ok(out.includes("// Non-secret environment variables."));
assert.equal(currentKvId(out, "staging"), KV);

// idempotent: second run creates nothing and rewrites nothing
m = mock({ existing: true });
const cfg = { text: out };
await run(["--env", "staging", "--name", "acme"], m, cfg);
assert.equal(cfg.text, out);
assert.ok(!m.calls.some((c) => c.join(" ").includes("create")));

// missing env block: throws instead of editing the wrong place
assert.throws(() => patchConfig("{}", "staging", {}), /no env\.staging/);

console.log("setup.mjs self-check ok");
