/// <reference types="@cloudflare/vitest-pool-workers" />
import {
	applyD1Migrations,
	createExecutionContext,
	env,
	waitOnExecutionContext,
} from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp, type WorkspaceFeatures } from "../src/embed";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";
const RANGE = "startDate=2026-01-01&endDate=2026-01-31";

let flags: NonNullable<WorkspaceFeatures["flags"]> = {};
const app = createApp({ workspaceFeatures: () => ({ flags }) });

let cookie = "";
const call = async (method: string, path: string, body?: unknown) => {
	const ctx = createExecutionContext();
	const res = await app.request(
		`${API}${path}`,
		{
			method,
			headers: {
				Cookie: cookie,
				Origin: "http://localhost:5173",
				"Content-Type": "application/json",
				"Idempotency-Key": `k-${crypto.randomUUID()}`,
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		},
		env as TestEnv,
		ctx,
	);
	await waitOnExecutionContext(ctx);
	return res;
};
const denied = async (res: Response, feature: string) => {
	expect(res.status).toBe(403);
	const json = (await res.json()) as { details?: Record<string, string> };
	expect(json.details).toEqual({ code: "feature_disabled", feature });
};
const notGated = async (res: Response) => {
	const text = await res.text();
	expect(text).not.toContain("feature_disabled");
};

const ADVANCED = [
	"/reports/profit-summary",
	"/reports/profit-products",
	"/reports/cancellations",
	"/reports/promotions",
	"/reports/shift-summary",
];
const BASIC = [
	"/reports/dashboard-summary",
	"/reports/low-stock",
	"/reports/sales",
	"/reports/products",
	"/reports/payment-methods",
	"/reports/cashier-performance",
];

beforeAll(async () => {
	await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
	cookie = await seedAndSignIn("gate-boss", "super_admin", {
		roleId: "role-super-admin",
	});
	await db()
		.prepare(
			"INSERT INTO roles (id, name, permissions, is_system) VALUES ('role-gate', 'gate-custom', '[]', 0)",
		)
		.run();
});

describe("feature-flag route gates (#626)", () => {
	// PNTC: GATE-P01
	it("GATE-P01 allows every gated route when the workspace has no flag set", async () => {
		flags = {};
		for (const p of [...ADVANCED, ...BASIC]) {
			expect((await call("GET", `${p}?${RANGE}`)).status).toBe(200);
		}
		expect((await call("GET", "/activity-logs")).status).toBe(200);
		expect((await call("GET", "/activity-logs/users")).status).toBe(200);
		expect((await call("GET", "/workspace-backup/export")).status).toBe(200);
		const made = await call("POST", "/roles", {
			name: "gate-made",
			permissions: [],
		});
		expect(made.status).toBe(201);
		const id = ((await made.json()) as { data: { id: string } }).data.id;
		expect(
			(await call("PUT", `/roles/${id}`, { name: "gate-ren" })).status,
		).toBe(200);
		expect((await call("DELETE", `/roles/${id}`)).status).toBe(200);
		await notGated(await call("POST", "/workspace-backup/restore", {}));
	});

	// PNTC: GATE-N01
	it("GATE-N01 reports.advanced off: advanced reports 403, basic reports keep working", async () => {
		flags = { "reports.advanced": false };
		for (const p of ADVANCED) {
			await denied(await call("GET", `${p}?${RANGE}`), "reports.advanced");
		}
		for (const p of BASIC) {
			expect((await call("GET", `${p}?${RANGE}`)).status).toBe(200);
		}
	});

	// PNTC: GATE-N02
	it("GATE-N02 rbac.custom_roles off: role create, update and delete 403, reads keep working", async () => {
		flags = { "rbac.custom_roles": false };
		await denied(
			await call("POST", "/roles", { name: "gate-no", permissions: [] }),
			"rbac.custom_roles",
		);
		await denied(
			await call("PUT", "/roles/role-gate", { name: "gate-changed" }),
			"rbac.custom_roles",
		);
		await denied(await call("DELETE", "/roles/role-gate"), "rbac.custom_roles");
		const row = await db()
			.prepare("SELECT name FROM roles WHERE id = 'role-gate'")
			.first<{ name: string }>();
		expect(row?.name).toBe("gate-custom");
		const list = await call("GET", "/roles");
		expect(list.status).toBe(200);
		const names = (
			(await list.json()) as { data: { name: string }[] }
		).data.map((r) => r.name);
		expect(names).toEqual(
			expect.arrayContaining(["super_admin", "gate-custom"]),
		);
		expect((await call("GET", "/roles/permissions")).status).toBe(200);
	});

	// PNTC: GATE-N03
	it("GATE-N03 backup.restore off: restore 403 before the key check, body read or any write; export stays", async () => {
		flags = { "backup.restore": false };
		const keyCount = () =>
			db().prepare("SELECT count(*) AS n FROM idempotency_keys").first<{
				n: number;
			}>();
		const n = (await keyCount())?.n;
		const ctx = createExecutionContext();
		// no Idempotency-Key and an invalid body: only the gate can answer 403
		const res = await app.request(
			`${API}/workspace-backup/restore`,
			{
				method: "POST",
				headers: { Cookie: cookie, Origin: "http://localhost:5173" },
				body: "not json",
			},
			env as TestEnv,
			ctx,
		);
		await waitOnExecutionContext(ctx);
		await denied(res, "backup.restore");
		expect((await keyCount())?.n).toBe(n);
		expect((await call("GET", "/workspace-backup/export")).status).toBe(200);
	});

	// PNTC: GATE-N04
	it("GATE-N04 activity_log off: activity log reads 403", async () => {
		flags = { activity_log: false };
		await denied(await call("GET", "/activity-logs"), "activity_log");
		await denied(await call("GET", "/activity-logs/users"), "activity_log");
	});

	// PNTC: GATE-N05
	it("GATE-N05 checkout, shift, order history and offline sync are never gated", async () => {
		flags = {
			"reports.export": false,
			"reports.advanced": false,
			"rbac.custom_roles": false,
			"backup.restore": false,
			activity_log: false,
		};
		await notGated(await call("GET", "/shifts/current"));
		await notGated(await call("GET", "/orders"));
		await notGated(await call("GET", "/payment-methods"));
		// checkout, incl. the offline-queue fields: an invalid body is a 400, never a feature 403
		const checkout = await call("POST", "/orders", {
			clientOrderId: "gate-offline",
			items: [],
		});
		expect(checkout.status).toBe(400);
		await notGated(checkout);
		expect((await call("GET", "/shifts/current")).status).toBe(200);
		expect((await call("GET", "/orders")).status).toBe(200);
	});
});
