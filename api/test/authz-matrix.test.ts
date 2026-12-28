/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import {
	normalizePermissions,
	type Permission,
	permissions,
} from "@lokakas/shared";
import { describe, expect, it } from "vitest";
import { type Clause, routes } from "./helpers/routes";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const ORIGIN = "http://localhost:8787";
const SLOW = 60_000;

type Res = { status: number; message: string };
const send = async (
	method: string,
	path: string,
	cookie: string,
	body?: unknown,
): Promise<Res> => {
	const res = await SELF.fetch(`${ORIGIN}${path.replace(/:\w+/g, "x")}`, {
		method,
		headers: {
			Cookie: cookie,
			...(method === "GET" || method === "DELETE"
				? {}
				: { "Content-Type": "application/json" }),
		},
		...(method === "GET" || method === "DELETE"
			? {}
			: { body: JSON.stringify(body ?? {}) }),
	});
	const json = (await res.json().catch(() => ({}))) as { message?: string };
	return { status: res.status, message: json.message ?? "" };
};
// The permission middleware's own refusal; a handler may still answer 403 for its own reasons.
const refused = (r: Res) =>
	r.status === 403 && /^Forbidden: requires .* permission/.test(r.message);
// Body that makes a handler fail fast instead of doing real work.
const BODY: Record<string, unknown> = {
	"POST /api/v1/backups/run": { kind: "weekly" },
};

// Storage is isolated per test in this pool, so every test seeds its own roles and users.
async function setup() {
	await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	await db()
		.prepare(
			"INSERT INTO roles (id, name, permissions, is_system) VALUES ('role-probe', 'probe', '[]', 0)",
		)
		.run();
	await seedUser("authz-probe", "probe", { roleId: "role-probe" });
	await seedUser("authz-super", "super_admin", { roleId: "role-super-admin" });
	return {
		probe: await signInCookie("authz-probe@example.com"),
		superCookie: await signInCookie("authz-super@example.com"),
	};
}
const setPerms = (id: string, perms: readonly string[]) =>
	db()
		.prepare("UPDATE roles SET permissions = ? WHERE id = ?")
		.bind(JSON.stringify(perms), id)
		.run();
const addRole = (id: string, perms: readonly string[]) =>
	db()
		.prepare(
			"INSERT INTO roles (id, name, permissions, is_system) VALUES (?, ?, ?, 0)",
		)
		.bind(id, id, JSON.stringify(perms))
		.run();

const gated = routes.filter((r) => r.clauses.length > 0);
// Routes sharing a requirement are checked together: one role update per group.
const groups = new Map<string, { clauses: Clause[]; routes: typeof gated }>();
for (const r of gated) {
	const sig = r.clauses.map((c) => c.join("|")).join("&");
	const g = groups.get(sig) ?? { clauses: r.clauses, routes: [] };
	g.routes.push(r);
	groups.set(sig, g);
}
const isWrite = (method: string) => method !== "GET";

describe("table-driven authz (#637 items 2, 5, 6, 8)", () => {
	// PNTC: AUTH-N88
	it(
		"AUTH-N88 a role holding everything except a route's key gets 403 on that route",
		async () => {
			const { probe } = await setup();
			const bad: string[] = [];
			for (const [sig, g] of groups) {
				const keys = new Set(g.clauses.flat());
				await setPerms(
					"role-probe",
					permissions.filter((p) => !keys.has(p)),
				);
				for (const r of g.routes) {
					const res = await send(r.method, r.path, probe, BODY[r.key]);
					if (!refused(res)) bad.push(`${r.key} [${sig}] -> ${res.status}`);
				}
			}
			expect(bad).toEqual([]);
		},
		SLOW,
	);

	// PNTC: AUTH-N95
	it("AUTH-N95 DELETE /customers/:id is in the matrix and needs customer.delete alone", () => {
		const r = gated.find((r) => r.key === "DELETE /api/v1/customers/:id");
		expect(r?.clauses).toEqual([["customer.delete"]]);
		expect(groups.get("customer.delete")?.routes).toContain(r);
	});

	// PNTC: AUTH-P56
	it(
		"AUTH-P56 a role holding only a route's key passes the permission check",
		async () => {
			const { probe } = await setup();
			const bad: string[] = [];
			for (const [sig, g] of groups) {
				const variants =
					g.clauses.length === 1
						? (g.clauses[0] as Clause).map((k) => [k])
						: [g.clauses.map((c) => c[0] as Permission)];
				for (const perms of variants) {
					await setPerms("role-probe", perms);
					for (const r of g.routes) {
						const res = await send(r.method, r.path, probe, BODY[r.key]);
						if (res.status === 401 || refused(res) || res.status >= 500)
							bad.push(`${r.key} [${sig}] with ${perms} -> ${res.status}`);
					}
				}
			}
			expect(bad).toEqual([]);
		},
		SLOW,
	);

	// Read paths of the shared data; categories and promotions have no read-by-id on these keys.
	const READS: Record<string, string[]> = {
		product: ["/products", "/products/p-1"],
		category: ["/categories", "/categories/count"],
		customer: ["/customers", "/customers/c-1"],
		promotion: ["/promotions"],
	};
	const seedReads = async () => {
		await db()
			.prepare("INSERT INTO products (id, name, price) VALUES ('p-1', 'P', 1)")
			.run();
		await db()
			.prepare("INSERT INTO customers (id, name) VALUES ('c-1', 'C')")
			.run();
	};

	// PNTC: AUTH-P57
	it(
		"AUTH-P57 a role holding only R.create (no data.read) reads R's list and detail",
		async () => {
			const { probe } = await setup();
			await seedReads();
			const bad: string[] = [];
			for (const [res, paths] of Object.entries(READS)) {
				const perms = normalizePermissions([`${res}.create`] as Permission[]);
				expect(perms).not.toContain("data.read");
				await setPerms("role-probe", perms);
				for (const p of paths) {
					const r = await send("GET", `/api/v1${p}`, probe);
					if (r.status !== 200) bad.push(`${p} with ${perms} -> ${r.status}`);
				}
			}
			expect(bad).toEqual([]);
		},
		SLOW,
	);

	// PNTC: AUTH-N94
	it(
		"AUTH-N94 a role with neither data.read nor a read key of R is refused on R's reads",
		async () => {
			const { probe } = await setup();
			await seedReads();
			const bad: string[] = [];
			for (const [res, paths] of Object.entries(READS)) {
				// every other resource's keys and pos.use, but nothing that implies this read
				const perms = permissions.filter(
					(p) => p !== "data.read" && !p.startsWith(`${res}.`),
				);
				await setPerms("role-probe", perms);
				for (const p of paths) {
					const r = await send("GET", `/api/v1${p}`, probe);
					if (!refused(r)) bad.push(`${p} -> ${r.status}`);
				}
			}
			expect(bad).toEqual([]);
		},
		SLOW,
	);

	// PNTC: AUTH-N89
	it(
		"AUTH-N89 a read-only role (every read key, no pos.use) cannot hit any write route",
		async () => {
			const { probe } = await setup();
			await setPerms(
				"role-probe",
				permissions.filter((p) => p.endsWith(".read")),
			);
			expect(permissions).toContain("data.read");
			const bad: string[] = [];
			for (const r of gated.filter((r) => isWrite(r.method))) {
				const res = await send(r.method, r.path, probe, BODY[r.key]);
				if (!refused(res)) bad.push(`${r.key} -> ${res.status}`);
			}
			expect(bad).toEqual([]);
			// ...and it does read the shared data
			for (const path of [
				"/products",
				"/categories",
				"/customers",
				"/promotions",
			])
				expect((await send("GET", `/api/v1${path}`, probe)).status, path).toBe(
					200,
				);
		},
		SLOW,
	);

	// PNTC: AUTH-N90
	it(
		"AUTH-N90 an empty role gets 403 everywhere except login and /me",
		async () => {
			const { probe } = await setup();
			await setPerms("role-probe", []);
			const bad: string[] = [];
			for (const r of gated) {
				const res = await send(r.method, r.path, probe, BODY[r.key]);
				if (!refused(res)) bad.push(`${r.key} -> ${res.status}`);
			}
			expect(bad).toEqual([]);
			expect((await send("GET", "/api/v1/me", probe)).status).toBe(200);
			expect((await send("GET", "/api/v1/workspaces", probe)).status).toBe(200);
		},
		SLOW,
	);

	// PNTC: AUTH-N91
	it("AUTH-N91 the last super_admin cannot be deleted, deactivated or demoted; nobody drops their own /roles access", async () => {
		const { probe, superCookie } = await setup();
		const supers = await db()
			.prepare(
				"SELECT count(*) AS n FROM user WHERE role_id = 'role-super-admin'",
			)
			.first<{ n: number }>();
		expect(supers?.n).toBe(1);
		const before = await db()
			.prepare("SELECT role_id, is_active FROM user WHERE id = 'authz-super'")
			.first();

		// an actor holding every permission still cannot touch it
		await db()
			.prepare(
				"INSERT OR IGNORE INTO roles (id, name, permissions, is_system) VALUES ('role-cashier', 'cashier', '[\"pos.use\",\"data.read\"]', 0)",
			)
			.run();
		await setPerms("role-probe", permissions);
		for (const [m, p, body] of [
			["DELETE", "/api/v1/users/authz-super", undefined],
			["POST", "/api/v1/users/authz-super/toggle-status", undefined],
			["PUT", "/api/v1/users/authz-super", { roleId: "role-cashier" }],
		] as const)
			expect((await send(m, p, probe, body)).status, `${m} ${p}`).toBe(403);
		// the super admin cannot do it to themselves either (self guards, then the super admin guard)
		for (const [m, p, body, status] of [
			["DELETE", "/api/v1/users/authz-super", undefined, 400],
			["POST", "/api/v1/users/authz-super/toggle-status", undefined, 400],
			["PUT", "/api/v1/users/authz-super", { roleId: "role-cashier" }, 403],
		] as const)
			expect((await send(m, p, superCookie, body)).status, `${m} ${p}`).toBe(
				status,
			);
		// the super_admin role itself is immutable and reserved
		expect(
			(
				await send("PUT", "/api/v1/roles/role-super-admin", superCookie, {
					permissions: ["pos.use"],
				})
			).status,
		).toBe(403);
		expect(
			(await send("DELETE", "/api/v1/roles/role-super-admin", superCookie))
				.status,
		).toBe(403);
		expect(
			(
				await send("POST", "/api/v1/roles", superCookie, {
					name: "super_admin",
					permissions: [],
				})
			).status,
		).toBe(400);
		expect(
			await db()
				.prepare("SELECT role_id, is_active FROM user WHERE id = 'authz-super'")
				.first(),
		).toEqual(before);

		// a role.manage holder cannot edit their own role into one without role.manage
		await setPerms("role-probe", ["role.manage", "user.read"]);
		const strip = await send("PUT", "/api/v1/roles/role-probe", probe, {
			permissions: ["user.read"],
		});
		expect(strip.status).toBe(400);
		expect(
			(await send("DELETE", "/api/v1/roles/role-probe", probe)).status,
		).toBe(409);
		const kept = await db()
			.prepare("SELECT permissions FROM roles WHERE id = 'role-probe'")
			.first<{ permissions: string }>();
		expect(JSON.parse(kept?.permissions ?? "[]")).toContain("role.manage");
		// other edits of the own role, keeping role.manage, still work
		expect(
			(
				await send("PUT", "/api/v1/roles/role-probe", probe, {
					permissions: ["role.manage"],
				})
			).status,
		).toBe(200);
	});

	// PNTC: AUTH-N92
	it(
		"AUTH-N92 nobody grants a permission they do not hold, for every permission",
		async () => {
			const { probe } = await setup();
			await addRole("role-esc-empty", []);
			await addRole("role-esc-target", []);
			await seedUser("esc-target", "esc", { roleId: "role-esc-empty" });
			const bad: string[] = [];
			for (const p of permissions) {
				await addRole(`role-esc-${p}`, [p]);
				// actor: every permission except p, not super admin
				await setPerms(
					"role-probe",
					permissions.filter((x) => x !== p),
				);
				const attempts = [
					[
						"POST /roles",
						"role.manage",
						() =>
							send("POST", "/api/v1/roles", probe, {
								name: `esc-new-${p}`,
								permissions: [p],
							}),
					],
					[
						"PUT /roles/:id",
						"role.manage",
						() =>
							send("PUT", "/api/v1/roles/role-esc-target", probe, {
								permissions: [p],
							}),
					],
					[
						"POST /users",
						"user.create",
						() =>
							send("POST", "/api/v1/users", probe, {
								name: "E",
								email: `esc-${p.replace(".", "-")}@example.com`,
								password: "password123",
								roleId: `role-esc-${p}`,
							}),
					],
					[
						"PUT /users/:id",
						"user.update",
						() =>
							send("PUT", "/api/v1/users/esc-target", probe, {
								roleId: `role-esc-${p}`,
							}),
					],
				] as const;
				for (const [label, gate, run] of attempts) {
					// the route's own gate key is the one missing: refused before the escalation check (AUTH-N88)
					if (gate === p) continue;
					const res = await run();
					if (res.status !== 403 || !/do not hold/.test(res.message))
						bad.push(`${label} [${p}] -> ${res.status} ${res.message}`);
				}

				// control: an actor that holds p is allowed to grant it
				await setPerms("role-probe", permissions);
				const ok = await send("POST", "/api/v1/roles", probe, {
					name: `esc-ok-${p}`,
					permissions: [p],
				});
				if (ok.status !== 201)
					bad.push(`control POST /roles [${p}] -> ${ok.status}`);
			}
			const target = await db()
				.prepare("SELECT role_id FROM user WHERE id = 'esc-target'")
				.first<{ role_id: string }>();
			expect(target?.role_id).toBe("role-esc-empty");
			expect(bad).toEqual([]);
		},
		SLOW,
	);

	// PNTC: AUTH-N93
	it("AUTH-N93 a removed pos.use means 403 on the next request, nothing is written", async () => {
		const { probe, superCookie } = await setup();
		await setPerms("role-probe", ["pos.use", "data.read"]);
		expect((await send("GET", "/api/v1/orders", probe)).status).toBe(200);
		expect((await send("GET", "/api/v1/shifts/current", probe)).status).toBe(
			200,
		);

		const removed = await send("PUT", "/api/v1/roles/role-probe", superCookie, {
			permissions: ["data.read"],
		});
		expect(removed.status).toBe(200);

		const count = async (t: string) =>
			(
				await db()
					.prepare(`SELECT count(*) AS n FROM ${t}`)
					.first<{ n: number }>()
			)?.n;
		const [orders, keys] = [
			await count("orders"),
			await count("idempotency_keys"),
		];
		// the same session cookie, no new sign-in: an offline-queued checkout is refused outright
		const sync = await SELF.fetch(`${ORIGIN}/api/v1/orders`, {
			method: "POST",
			headers: {
				Cookie: probe,
				"Content-Type": "application/json",
				"Idempotency-Key": "authz-offline-1",
			},
			body: JSON.stringify({
				clientOrderId: "authz-offline-1",
				items: [{ productId: "p", quantity: 1 }],
			}),
		});
		expect(sync.status).toBe(403);
		expect(await count("orders")).toBe(orders);
		expect(await count("idempotency_keys")).toBe(keys);
		for (const path of [
			"/api/v1/orders",
			"/api/v1/shifts/current",
			"/api/v1/payment-methods",
		])
			expect((await send("GET", path, probe)).status, path).toBe(403);
		// data.read is untouched
		expect((await send("GET", "/api/v1/products", probe)).status).toBe(200);
		// granting it back restores access on the next request
		await setPerms("role-probe", ["pos.use"]);
		expect((await send("GET", "/api/v1/orders", probe)).status).toBe(200);
		expect((await send("GET", "/api/v1/products", probe)).status).toBe(403);
	});
});
