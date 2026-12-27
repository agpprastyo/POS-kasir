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

/** Compares parsed per-route `requirePermission(...)` guards in API routes against `RBAC_RULES`. */
export function checkApiGuards({ apiGuards, rbacRules }) {
	const errors = [];
	const toList = (need) =>
		typeof need === "string" ? [need] : "all" in need ? need.all : need;
	for (const { key, perms } of apiGuards) {
		const webNeed = rbacRules[key];
		if (!webNeed) {
			errors.push(`RBAC_RULES: missing ${key} (api: ${perms.join(", ")})`);
			continue;
		}
		const apiSorted = [...new Set(perms)].sort();
		const webSorted = [...new Set(toList(webNeed))].sort();
		const matches =
			typeof webNeed === "object" && "all" in webNeed
				? apiSorted.every((p) => webSorted.includes(p))
				: JSON.stringify(apiSorted) === JSON.stringify(webSorted);
		if (!matches) {
			errors.push(
				`RBAC_RULES[${key}]: api requires [${apiSorted.join(", ")}] vs web [${webSorted.join(", ")}]`,
			);
		}
	}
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
	assert.deepEqual(
		checkApiGuards({
			apiGuards: [
				{ key: "GET /a", perms: ["a.read", "data.read"] },
				{ key: "POST /r", perms: ["pos.use"] },
			],
			rbacRules: {
				"GET /a": ["data.read", "a.read"],
				"POST /r": { all: ["pos.use", "order.refund"] },
			},
		}),
		[],
	);
	assert.equal(
		checkApiGuards({
			apiGuards: [{ key: "GET /missing", perms: ["a.read"] }],
			rbacRules: {},
		}).length,
		1,
	);
	assert.equal(
		checkApiGuards({
			apiGuards: [{ key: "GET /a", perms: ["a.read"] }],
			rbacRules: { "GET /a": ["data.read"] },
		}).length,
		1,
	);
	console.log("permission-sync self-test ok");
	process.exit(0);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { permissions } = await import(join(root, "shared/src/permissions.ts"));
const { MATRIX_ACTIONS, MATRIX_RESOURCES, SINGLE_PERMISSIONS } = await import(
	join(root, "web/src/components/roles/matrix.ts")
);
const { RBAC_RULES } = await import(
	join(root, "web/src/lib/auth/rbacRules.ts")
);
const locale = (l) =>
	JSON.parse(readFileSync(join(root, `web/src/lib/locales/${l}.json`), "utf8"))
		.roles;
const dir = join(root, "docs/pntc");
const pntcRows = readdirSync(dir)
	.filter((f) => f.endsWith(".md"))
	.flatMap((f) => readFileSync(join(dir, f), "utf8").split("\n"))
	.filter((l) => /^\| *[A-Z]{2,6}-[PN]\d+ *\|/.test(l));

const routeFiles = {
	miscRoutes: "api/src/routes/misc.ts",
	userRoutes: "api/src/routes/users.ts",
	roleRoutes: "api/src/routes/roles.ts",
	categoryRoutes: "api/src/routes/categories.ts",
	cancellationReasonRoutes: "api/src/routes/cancellationReasons.ts",
	productRoutes: "api/src/routes/products.ts",
	orderRoutes: "api/src/routes/orders.ts",
	promotionRoutes: "api/src/routes/promotions.ts",
	shiftRoutes: "api/src/routes/shifts.ts",
	customerRoutes: "api/src/routes/customers.ts",
	reportRoutes: "api/src/routes/reports.ts",
	settingRoutes: "api/src/routes/settings.ts",
	backupRoutes: "api/src/routes/backups.ts",
	workspaceBackupRoutes: "api/src/routes/workspaceBackup.ts",
};
const normApiPath = (prefix, p) => {
	const raw = (prefix === "/" ? "" : prefix) + (p === "/" ? "" : p);
	return (
		raw.replace(/^\/api\/v1/, "").replace(/:([a-zA-Z0-9_]+)/g, "{$1}") || "/"
	);
};
const appSrc = readFileSync(join(root, "api/src/app.ts"), "utf8");
const apiGuards = [];
for (const [, prefix, varName] of appSrc.matchAll(
	/app\.route\("([^"]+)",\s*(\w+)\)/g,
)) {
	const rel = routeFiles[varName];
	if (!rel) continue;
	const src = readFileSync(join(root, rel), "utf8");
	const re = new RegExp(
		`${varName}\\.(get|post|put|patch|delete)\\(\\s*"([^"]+)"\\s*,([\\s\\S]*?)requirePermission\\(([^)]+)\\)`,
		"g",
	);
	for (const [, method, path, between, permArgs] of src.matchAll(re)) {
		if (between.includes("});") || between.includes("=>")) continue;
		const perms = [...permArgs.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
		apiGuards.push({
			key: `${method.toUpperCase()} ${normApiPath(prefix, path)}`,
			perms,
		});
	}
}

const errors = [
	...check({
		shared: [...permissions],
		matrix: [
			...MATRIX_RESOURCES.flatMap((r) =>
				MATRIX_ACTIONS.map((a) => `${r}.${a}`),
			),
			...SINGLE_PERMISSIONS,
		],
		resources: [...MATRIX_RESOURCES],
		actions: [...MATRIX_ACTIONS],
		locales: { en: locale("en"), id: locale("id") },
		pntcRows,
	}),
	...checkApiGuards({ apiGuards, rbacRules: RBAC_RULES }),
];
if (errors.length) {
	for (const e of errors) console.error(`::error::permission sync: ${e}`);
	process.exit(1);
}
console.log(
	`permission sync ok: ${permissions.length} permissions, ${apiGuards.length} api route guards`,
);
