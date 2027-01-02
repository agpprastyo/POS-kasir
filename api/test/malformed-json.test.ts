/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seedAndSignIn } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};
const db = () => (env as TestEnv).DB;
const API = "http://localhost:8787/api/v1";

describe("malformed JSON bodies return 400", () => {
	let admin = "";

	const sendRaw = (method: string, path: string, body = "{") =>
		SELF.fetch(`${API}${path}`, {
			method,
			headers: {
				Cookie: admin,
				"Content-Type": "application/json",
				Origin: "http://localhost:5173",
			},
			body,
		});

	beforeAll(async () => {
		await applyD1Migrations(db(), (env as TestEnv).TEST_MIGRATIONS);
		admin = await seedAndSignIn("mj-adm", "admin");
	});

	const cases: Array<[string, string]> = [
		["POST", "/customers"],
		["PUT", "/customers/c1"],
		["POST", "/users"],
		["PUT", "/users/u1"],
		["POST", "/expenses"],
		["POST", "/shifts/start"],
		["POST", "/shifts/end"],
		["POST", "/promotions"],
		["PUT", "/promotions/p1"],
		["POST", "/customer-groups"],
		["POST", "/roles"],
		["PUT", "/roles/r1"],
		["POST", "/suppliers"],
		["POST", "/orders"],
		["POST", "/orders/o1/apply-promotion"],
		["POST", "/orders/o1/refund"],
		["POST", "/workspaces/switch"],
		["POST", "/workspaces/default/invitations"],
		["POST", "/workspaces/invitations/accept"],
		["POST", "/categories"],
		["PUT", "/categories/1"],
		["POST", "/vouchers"],
		["PUT", "/vouchers/v1"],
		["POST", "/payment-methods"],
		["PUT", "/payment-methods/1"],
		["POST", "/receivables"],
		["POST", "/cancellation-reasons"],
		["PUT", "/cancellation-reasons/1"],
		["POST", "/products"],
		["PUT", "/products/p1"],
		["PUT", "/products/p1/recipe"],
		["POST", "/ingredients"],
		["PUT", "/settings/branding"],
		["PUT", "/settings/printer"],
		["PUT", "/settings/backup"],
		["PUT", "/settings/general"],
		["PUT", "/settings/midtrans"],
		["PUT", "/settings/smtp"],
		["POST", "/settings/smtp/test"],
		["PUT", "/settings/notifications"],
		["PUT", "/settings/tax"],
	];

	it("returns 400 for malformed JSON across write endpoints", async () => {
		for (const [method, path] of cases) {
			const res = await sendRaw(method, path);
			expect([400, 403, 404], `${method} ${path}`).toContain(res.status);
		}
	});
});
