#!/usr/bin/env node
// Self-check for setup.mjs (#486): mocked wrangler, no Cloudflare. Run: npm run setup:check
// Not named *.test.* on purpose: vitest here runs in the Workers pool, not Node.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	currentId,
	main,
	names,
	patchConfig,
	wranglerRunner,
} from "./setup.mjs";

const real = readFileSync(
	new URL("../wrangler.jsonc", import.meta.url),
	"utf8",
);
const DB = "11111111-2222-3333-4444-555555555555";
const KV = "a".repeat(32);

function mock({ existing = false, secretList, env = "staging" } = {}) {
	const calls = [];
	const state = {
		db: existing,
		kv: existing,
		r2: existing,
		secrets: ["BETTER_AUTH_SECRET"],
	};
	const n = names("acme", env);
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
				if (k === "secret list") {
					if (secretList) return secretList();
					return JSON.stringify(state.secrets.map((name) => ({ name })));
				}
				throw new Error(`unexpected capture ${args.join(" ")}`);
			},
			inherit: (args) => {
				calls.push(["inherit", ...args]);
				if (args[1] === "put") state.secrets.push(args[2]);
			},
		},
	};
}

const logs = [];
async function run(argv, m, cfg = { text: real }) {
	logs.length = 0;
	await main(argv, {
		wrangler: m.wrangler,
		ask: async () => false,
		log: (x) => logs.push(x),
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
assert.equal(currentId(out, "staging", "id"), KV);
assert.ok(
	!logs.join("\n").includes("INCOMPLETE"),
	"both required secrets set at the end",
);
assert.ok(logs.join("\n").includes("WARNING: --name is not pos-kasir"));

// idempotent: second run creates nothing and rewrites nothing
m = mock({ existing: true });
const cfg = { text: out };
await run(["--env", "staging", "--name", "acme"], m, cfg);
assert.equal(cfg.text, out);
assert.ok(!m.calls.some((c) => c.join(" ").includes("create")));

// secret list: generic error (network, 5xx, token scope) stops the run, no secret put
for (const err of [
	new Error("fetch failed"),
	Object.assign(new Error("Command failed"), {
		stderr:
			"A request to the Cloudflare API failed. [code: 10000] Authentication error",
	}),
]) {
	m = mock({
		existing: true,
		secretList: () => {
			throw err;
		},
	});
	await assert.rejects(run(["--env", "staging", "--name", "acme"], m));
	assert.ok(
		!m.calls.some((c) => c.includes("put")),
		"no secret put after list error",
	);
}
// Worker not deployed yet: that one case means "no secrets", puts both required
m = mock({
	existing: true,
	secretList: () => {
		// Verbatim from wrangler 4.171 `secret list` (wrangler-dist/cli.js)
		throw Object.assign(new Error("Command failed"), {
			stderr:
				'Worker "pos-kasir-api-staging" (env: staging) not found.\n\nIf this is a new Worker, run `wrangler deploy` first to create it.\nOtherwise, check that the Worker name is correct and you\'re logged into the right account.',
		});
	},
});
await run(["--env", "staging", "--name", "acme"], m);
assert.equal(m.calls.filter((c) => c.includes("put")).length, 2);

// other "not found" errors are not Worker-missing: must rethrow, no put
for (const stderr of [
	'Database "x" not found',
	"Route not found",
	'Binding "KV" not found',
	"A request failed. [code: 10007] Not found",
]) {
	m = mock({
		existing: true,
		secretList: () => {
			throw Object.assign(new Error("Command failed"), { stderr });
		},
	});
	await assert.rejects(run(["--env", "staging", "--name", "acme"], m));
	assert.ok(!m.calls.some((c) => c.includes("put")), stderr);
}

// replacing a real id logs old and new; default name logs no rename warning
m = mock({ env: "production" });
await run(["--env", "production", "--name", "acme"], m, {
	text: real,
});
assert.ok(logs.some((l) => /replacing D1 database_id.*f0f2edeb/.test(l)));
assert.ok(logs.some((l) => /replacing KV id.*3fa8aa75/.test(l)));
await run(["--env", "staging", "--dry-run"], mock());
assert.ok(!logs.join("\n").includes("WARNING"));

// declined/failed secret prompt: end of run reports what is missing
m = mock({ existing: true });
m.wrangler.inherit = (a) => m.calls.push(["inherit", ...a]);
await run(["--env", "staging", "--name", "acme"], m);
assert.ok(logs.some((l) => /INCOMPLETE.*BACKUP_PASSPHRASE/.test(l)));

// real runner: argv array, no shell; secret put is stdio inherit, never piped
const seen = [];
const r = wranglerRunner((cmd, args, opts) => {
	seen.push({ cmd, args, opts });
	return "";
});
r.inherit(["secret", "put", "X", "--env", "staging"]);
r.capture(["d1", "list", "--json"]);
assert.equal(seen[0].cmd, "npx");
assert.deepEqual(seen[0].args, [
	"wrangler",
	"secret",
	"put",
	"X",
	"--env",
	"staging",
]);
assert.equal(seen[0].opts.stdio, "inherit");
assert.equal(seen[0].opts.shell, undefined);
assert.notEqual(seen[1].opts.stdio, "inherit");

// malformed jsonc must throw, not hang
assert.throws(() => patchConfig('{"env":{"staging":{"a":"x', "staging", {}));
assert.throws(() => patchConfig('{"env":{"staging":{/* x', "staging", {}));

// missing env block: throws instead of editing the wrong place
assert.throws(() => patchConfig("{}", "staging", {}), /no env\.staging/);

console.log("setup.mjs self-check ok");
