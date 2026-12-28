/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env } from "cloudflare:test";
import { permissions } from "@lokakas/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, schema } from "../src/db";
import { listMemberships, provisionUserWorkspace } from "../src/lib/workspace";
import { seedUser } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

describe("provisionUserWorkspace", () => {
	beforeAll(async () => {
		const testEnv = env as TestEnv;
		await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);
	});

	it("creates a workspace and super_admin membership for a user without memberships", async () => {
		const testEnv = env as TestEnv;
		const userId = "u-new-ws-owner";
		await seedUser(userId, "cashier", {
			email: "newowner@example.com",
			name: "New Owner",
		});

		const db = createDb(testEnv.DB);
		await db.delete(schema.workspaceMembers);

		const createdId = await provisionUserWorkspace(
			testEnv.DB,
			{ id: userId, name: "New Owner", email: "newowner@example.com" },
			permissions,
		);

		expect(createdId).toBeTruthy();
		const memberships = await listMemberships(testEnv.DB, userId);
		expect(memberships).toHaveLength(1);
		expect(memberships[0]?.workspaceId).toBe(createdId);
		expect(memberships[0]?.roleName).toBe("super_admin");
		expect(memberships[0]?.permissions.length).toBe(permissions.length);
	});

	it("returns null and does not create another workspace if user already has a membership", async () => {
		const testEnv = env as TestEnv;
		const userId = "u-existing-ws-member";
		await seedUser(userId, "cashier", {
			email: "existing@example.com",
			name: "Existing Member",
		});

		const before = await listMemberships(testEnv.DB, userId);
		expect(before.length).toBeGreaterThan(0);

		const createdId = await provisionUserWorkspace(
			testEnv.DB,
			{ id: userId, name: "Existing Member", email: "existing@example.com" },
			permissions,
		);

		expect(createdId).toBeNull();
		const after = await listMemberships(testEnv.DB, userId);
		expect(after).toHaveLength(before.length);
	});
});
