// Usage: bun scripts/check-permission-sync.mjs [--self-test]   (#637 item 7, #641)
// Fails when the permissions in shared/ drift from the web role-form matrix, the en/id locale labels or
// the PNTC rows in docs/pntc. Run with bun (or node >= 22.18): it imports TypeScript sources.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Pure check: every list must equal `shared`; every permission needs a PNTC row mentioning it in backticks. */
export function check({
	shared,
	matrix,
	locales,
	pntcRows,
	resources = [],
	actions = [],
}) {
	const errors = [];
	const diff = (name, got, want = shared) => {
		const missing = want.filter((p) => !got.includes(p));
		const extra = got.filter((p) => !want.includes(p));
		if (missing.length) errors.push(`${name}: missing ${missing.join(", ")}`);
		if (extra.length) errors.push(`${name}: unknown ${extra.join(", ")}`);
	};
	diff("web matrix", matrix);
	// `locales[lang]` = the `roles` object: permission labels, matrix row/column labels, form hints.
	for (const [lang, roles] of Object.entries(locales)) {
		diff(`locale ${lang} roles.permissions`, Object.keys(roles.permissions));
		diff(
			`locale ${lang} roles.resources`,
			Object.keys(roles.resources ?? {}),
			resources,
		);
		diff(
			`locale ${lang} roles.actions`,
			Object.keys(roles.actions ?? {}),
			actions,
		);
		for (const k of ["own_role_hint", "implied_hint"])
			if (!roles.form?.[k])
				errors.push(`locale ${lang} roles.form.${k}: missing`);
	}
	for (const p of shared)
		if (!pntcRows.some((r) => r.includes(`\`${p}\``)))
			errors.push(`docs/pntc: no scenario row mentions \`${p}\``);
	return errors;
}

if (process.argv[2] === "--self-test") {
	const roles = {
		permissions: { "a.read": "A", "pos.use": "P" },
		resources: { a: "A" },
		actions: { read: "R" },
		form: { own_role_hint: "h", implied_hint: "h" },
	};
	const ok = {
		shared: ["a.read", "pos.use"],
		matrix: ["pos.use", "a.read"],
		resources: ["a"],
		actions: ["read"],
		locales: { en: roles, id: roles },
		pntcRows: ["| X-P01 | `a.read` `pos.use` |"],
	};
	assert.deepEqual(check(ok), []);
	assert.equal(check({ ...ok, shared: [...ok.shared, "b.read"] }).length, 4);
	assert.equal(check({ ...ok, matrix: ["pos.use"] }).length, 1);
	const bad = (patch) =>
		check({ ...ok, locales: { ...ok.locales, id: { ...roles, ...patch } } });
	assert.equal(bad({ permissions: { "a.read": "A" } }).length, 1);
	assert.equal(bad({ resources: {} }).length, 1);
	assert.equal(bad({ actions: { read: "R", wipe: "W" } }).length, 1);
	assert.equal(bad({ form: { own_role_hint: "h" } }).length, 1);
	assert.equal(check({ ...ok, pntcRows: ["| X-P01 | `a.read` |"] }).length, 1);
	console.log("permission-sync self-test ok");
	process.exit(0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { permissions } = await import(join(root, "shared/src/permissions.ts"));
const { MATRIX_ACTIONS, MATRIX_RESOURCES, SINGLE_PERMISSIONS } = await import(
	join(root, "web/src/components/roles/matrix.ts")
);
const locale = (l) =>
	JSON.parse(readFileSync(join(root, `web/src/lib/locales/${l}.json`), "utf8"))
		.roles;
const dir = join(root, "docs/pntc");
const pntcRows = readdirSync(dir)
	.filter((f) => f.endsWith(".md"))
	.flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n"))
	.filter((l) => /^\| *[A-Z]{2,6}-[PN]\d+ *\|/.test(l));
const errors = check({
	shared: [...permissions],
	matrix: [
		...MATRIX_RESOURCES.flatMap((r) => MATRIX_ACTIONS.map((a) => `${r}.${a}`)),
		...SINGLE_PERMISSIONS,
	],
	resources: [...MATRIX_RESOURCES],
	actions: [...MATRIX_ACTIONS],
	locales: { en: locale("en"), id: locale("id") },
	pntcRows,
});
if (errors.length) {
	for (const e of errors) console.error(`::error::permission sync: ${e}`);
	process.exit(1);
}
console.log(`permission sync ok: ${permissions.length} permissions`);
