/// <reference types="@cloudflare/vitest-pool-workers" />
import { applyD1Migrations, env, SELF } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { createDb, schema } from "../src/db";
import { seedUser, signInCookie } from "./helpers/seed";

type TestEnv = Env & {
	TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1];
};

describe("workspace invitations and owner-only membership", () => {
	const ownerId = "u-inv-owner";
	const cashierId = "u-inv-cashier";
	const inviteeId = "u-inv-invitee";
	let ownerCookie = "";
	let cashierCookie = "";
	let inviteeCookie = "";

	beforeAll(async () => {
		const testEnv = env as TestEnv;
		await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

		await seedUser(ownerId, "super_admin", {
			email: "inv-owner@example.com",
			name: "Owner",
			roleId: "role-super-admin",
		});
		await seedUser(cashierId, "cashier", {
			email: "inv-cashier@example.com",
			name: "Cashier",
		});
		await seedUser(inviteeId, "cashier", {
			email: "inv-invitee@example.com",
			name: "Invitee",
		});

		const db = createDb(testEnv.DB);
		await db
			.delete(schema.workspaceMembers)
			.where(eq(schema.workspaceMembers.userId, inviteeId));

		ownerCookie = await signInCookie("inv-owner@example.com");
		cashierCookie = await signInCookie("inv-cashier@example.com");
		inviteeCookie = await signInCookie("inv-invitee@example.com");
	});

	it("returns 403 for non-owner trying to invite, list, or remove members", async () => {
		const createRes = await SELF.fetch(
			"http://localhost/api/v1/workspaces/default/invitations",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					cookie: cashierCookie,
				},
				body: JSON.stringify({
					email: "someone@example.com",
					roleId: "role-cashier",
				}),
			},
		);
		expect(createRes.status).toBe(403);

		const listRes = await SELF.fetch(
			"http://localhost/api/v1/workspaces/default/invitations",
			{ headers: { cookie: cashierCookie } },
		);
		expect(listRes.status).toBe(403);

		const removeRes = await SELF.fetch(
			`http://localhost/api/v1/workspaces/default/members/${ownerId}`,
			{ method: "DELETE", headers: { cookie: cashierCookie } },
		);
		expect(removeRes.status).toBe(403);
	});

	it("allows owner to invite and invitee to accept, then owner to remove", async () => {
		const createRes = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:5173",
					cookie: ownerCookie,
				},
				body: JSON.stringify({
					email: "inv-invitee@example.com",
					roleId: "role-cashier",
				}),
			},
		);
		expect(createRes.status).toBe(201);
		const created = (await createRes.json()) as {
			data: { id: string; token: string };
		};

		const acceptRes = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					cookie: inviteeCookie,
				},
				body: JSON.stringify({ token: created.data.token }),
			},
		);
		expect(acceptRes.status).toBe(200);

		const reAccept = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					cookie: inviteeCookie,
				},
				body: JSON.stringify({ token: created.data.token }),
			},
		);
		expect(reAccept.status).toBe(400);

		const removeRes = await SELF.fetch(
			`http://localhost/api/v1/workspaces/default/members/${inviteeId}`,
			{ method: "DELETE", headers: { cookie: ownerCookie } },
		);
		expect(removeRes.status).toBe(200);
	});

	it("rejects revoked and expired invitations", async () => {
		const createRes = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:5173",
					cookie: ownerCookie,
				},
				body: JSON.stringify({
					email: "revoked@example.com",
					roleId: "role-cashier",
				}),
			},
		);
		const created = (await createRes.json()) as {
			data: { id: string; token: string };
		};

		const revokeRes = await SELF.fetch(
			`http://localhost/api/v1/workspaces/default/invitations/${created.data.id}`,
			{ method: "DELETE", headers: { cookie: ownerCookie } },
		);
		expect(revokeRes.status).toBe(200);

		const acceptRevoked = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					cookie: inviteeCookie,
				},
				body: JSON.stringify({ token: created.data.token }),
			},
		);
		expect(acceptRevoked.status).toBe(400);

		const testEnv = env as TestEnv;
		const db = createDb(testEnv.DB);
		const expiredToken = "expired-token-545";
		await db.insert(schema.invitations).values({
			id: "inv-expired-545",
			workspaceId: "default",
			email: "expired@example.com",
			roleId: "role-cashier",
			token: expiredToken,
			expiresAt: new Date(Date.now() - 60_000).toISOString(),
			createdBy: ownerId,
			createdAt: new Date().toISOString(),
		});

		const acceptExpired = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					cookie: inviteeCookie,
				},
				body: JSON.stringify({ token: expiredToken }),
			},
		);
		expect(acceptExpired.status).toBe(400);
	});

	it("handles owner list, validation 400, 404, and last-owner protection", async () => {
		const listRes = await SELF.fetch(
			"http://localhost/api/v1/workspaces/default/invitations",
			{ headers: { cookie: ownerCookie } },
		);
		expect(listRes.status).toBe(200);

		const badInvite = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:5173",
					cookie: ownerCookie,
				},
				body: JSON.stringify({ email: "not-an-email", roleId: "role-cashier" }),
			},
		);
		expect(badInvite.status).toBe(400);

		const unknownRole = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations",
			{
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:5173",
					cookie: ownerCookie,
				},
				body: JSON.stringify({ email: "a@b.com", roleId: "no-such-role" }),
			},
		);
		expect(unknownRole.status).toBe(404);

		const revokeForbidden = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations/missing",
			{ method: "DELETE", headers: { cookie: cashierCookie } },
		);
		expect(revokeForbidden.status).toBe(403);

		const revokeMissing = await SELF.fetch(
			"http://localhost:8787/api/v1/workspaces/default/invitations/missing",
			{ method: "DELETE", headers: { cookie: ownerCookie } },
		);
		expect(revokeMissing.status).toBe(404);

		const badAccept = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: { "content-type": "application/json", cookie: inviteeCookie },
				body: JSON.stringify({ token: "" }),
			},
		);
		expect(badAccept.status).toBe(400);

		const missingAccept = await SELF.fetch(
			"http://localhost/api/v1/workspaces/invitations/accept",
			{
				method: "POST",
				headers: { "content-type": "application/json", cookie: inviteeCookie },
				body: JSON.stringify({ token: "unknown-token" }),
			},
		);
		expect(missingAccept.status).toBe(404);

		const missingMember = await SELF.fetch(
			"http://localhost/api/v1/workspaces/default/members/no-such-user",
			{ method: "DELETE", headers: { cookie: ownerCookie } },
		);
		expect(missingMember.status).toBe(404);

		const lastOwner = await SELF.fetch(
			`http://localhost/api/v1/workspaces/default/members/${ownerId}`,
			{ method: "DELETE", headers: { cookie: ownerCookie } },
		);
		expect(lastOwner.status).toBe(400);
	});
});
