import {
	type User,
	type UserToggle,
	userCreate,
	userUpdate,
} from "@pos-kasir/shared";
import { hashPassword } from "better-auth/crypto";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import * as z from "zod";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { created, fail, ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const userRoutes = new Hono<AppEnv>();

userRoutes.use("*", requireAuth);

const publicUser = {
	id: schema.user.id,
	name: schema.user.name,
	email: schema.user.email,
	role: schema.user.role,
	image: schema.user.image,
	isActive: schema.user.isActive,
	createdAt: schema.user.createdAt,
};

const toUser = (r: { createdAt: Date } & Omit<User, "createdAt">): User => ({
	...r,
	createdAt: r.createdAt.toISOString(),
});

// Drizzle wraps D1 errors and puts bound params in `message`; match the driver error in `cause` only.
const isEmailConflict = (e: unknown) => {
	const src = e instanceof Error && e.cause ? e.cause : e;
	return /UNIQUE constraint failed: user\.email/.test(
		src instanceof Error ? src.message : String(src),
	);
};

userRoutes.get("/", requireRole("manager"), async (c) => {
	const db = createDb(c.env.DB);
	const rows = await db.select(publicUser).from(schema.user);
	return ok(c, rows.map(toUser));
});

userRoutes.get("/:id", requireRole("manager"), async (c) => {
	const db = createDb(c.env.DB);
	const [found] = await db
		.select(publicUser)
		.from(schema.user)
		.where(eq(schema.user.id, c.req.param("id")))
		.limit(1);

	if (!found) return fail(c, "User not found", 404);
	return ok(c, toUser(found));
});

userRoutes.post("/", requireRole("admin"), async (c) => {
	const parsed = userCreate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const { password, ...fields } = parsed.data;

	const db = createDb(c.env.DB);
	const [taken] = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.email, fields.email))
		.limit(1);
	if (taken) return fail(c, "Email already registered", 409);

	const id = crypto.randomUUID();
	const now = new Date();
	try {
		await db.batch([
			db.insert(schema.user).values({
				id,
				...fields,
				emailVerified: true,
				createdAt: now,
				updatedAt: now,
			}),
			db.insert(schema.account).values({
				id: crypto.randomUUID(),
				accountId: id,
				providerId: "credential",
				userId: id,
				password: await hashPassword(password),
				createdAt: now,
				updatedAt: now,
			}),
		]);
	} catch (e) {
		// concurrent insert of the same email passes the check above; the UNIQUE index decides
		if (isEmailConflict(e)) return fail(c, "Email already registered", 409);
		throw e;
	}

	logActivity(c, {
		action: "CREATE",
		entity: "USER",
		entityId: id,
		details: { email: fields.email, role: fields.role },
	});
	return created(c, {
		id,
		...fields,
		image: null,
		isActive: true,
		createdAt: now.toISOString(),
	} satisfies User);
});

userRoutes.put("/:id", requireRole("admin"), async (c) => {
	const id = c.req.param("id");
	const parsed = userUpdate.safeParse(await c.req.json().catch(() => null));
	if (!parsed.success)
		return fail(c, "Validation error", 400, z.flattenError(parsed.error));
	const changes = parsed.data;
	const actor = c.get("user");
	// own role may be sent back unchanged (web dialog always sends it); only a change is rejected,
	// so the acting admin always stays admin and the last admin cannot be demoted
	if (actor?.id === id && changes.role && changes.role !== actor.role) {
		return fail(c, "Cannot change your own role", 400);
	}

	const db = createDb(c.env.DB);
	const [found] = await db
		.select({ id: schema.user.id })
		.from(schema.user)
		.where(eq(schema.user.id, id))
		.limit(1);
	if (!found) return fail(c, "User not found", 404);

	if (changes.email) {
		const [taken] = await db
			.select({ id: schema.user.id })
			.from(schema.user)
			.where(and(eq(schema.user.email, changes.email), ne(schema.user.id, id)))
			.limit(1);
		if (taken) return fail(c, "Email already registered", 409);
	}

	try {
		const [updated] = await db
			.update(schema.user)
			.set({ ...changes, updatedAt: new Date() })
			.where(eq(schema.user.id, id))
			.returning(publicUser);
		if (!updated) return fail(c, "User not found", 404);
		logActivity(c, {
			action: "UPDATE",
			entity: "USER",
			entityId: id,
			details: { fields: Object.keys(changes) },
		});
		return ok(c, toUser(updated));
	} catch (e) {
		if (isEmailConflict(e)) return fail(c, "Email already registered", 409);
		throw e;
	}
});

userRoutes.post("/:id/toggle-status", requireRole("admin"), async (c) => {
	const id = c.req.param("id");
	const currentUser = c.get("user");
	if (currentUser?.id === id) {
		return fail(c, "Cannot toggle your own status", 400);
	}
	const db = createDb(c.env.DB);
	const [found] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.id, id))
		.limit(1);
	if (!found) return fail(c, "User not found", 404);

	const nextStatus = !found.isActive;
	await db
		.update(schema.user)
		.set({ isActive: nextStatus, updatedAt: new Date() })
		.where(eq(schema.user.id, id));

	if (!nextStatus) {
		await db.delete(schema.session).where(eq(schema.session.userId, id));
	}

	logActivity(c, {
		action: "UPDATE",
		entity: "USER",
		entityId: id,
		details: { isActive: nextStatus },
	});
	const toggled: UserToggle = { id, isActive: nextStatus };
	return ok(c, toggled, "User status toggled");
});

userRoutes.delete("/:id", requireRole("admin"), async (c) => {
	const id = c.req.param("id");
	const currentUser = c.get("user");
	if (currentUser?.id === id) {
		return fail(c, "Cannot delete your own account", 400);
	}
	const db = createDb(c.env.DB);
	const [deactivated] = await db
		.update(schema.user)
		.set({ isActive: false, updatedAt: new Date() })
		.where(eq(schema.user.id, id))
		.returning({ id: schema.user.id });
	if (!deactivated) return fail(c, "User not found", 404);
	await db.delete(schema.session).where(eq(schema.session.userId, id));
	logActivity(c, { action: "DELETE", entity: "USER", entityId: id });
	return ok(c, null, "User deactivated");
});
