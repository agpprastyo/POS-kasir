import type { User, UserToggle } from "@pos-kasir/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "../db";
import { logActivity } from "../lib/activity";
import { fail, ok } from "../lib/response";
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
