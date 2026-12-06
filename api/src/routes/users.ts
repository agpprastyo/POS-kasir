import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "../db";
import { fail, ok } from "../lib/response";
import { requireAuth, requireRole } from "../middleware/auth";
import type { AppEnv } from "../types";

export const userRoutes = new Hono<AppEnv>();

userRoutes.use("*", requireAuth);

userRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role,
      image: schema.user.image,
      isActive: schema.user.isActive,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user);
  return ok(c, rows);
});

userRoutes.get("/:id", requireRole("manager"), async (c) => {
  const db = createDb(c.env.DB);
  const [found] = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role,
      image: schema.user.image,
      isActive: schema.user.isActive,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, c.req.param("id")))
    .limit(1);

  if (!found) return fail(c, "User not found", 404);
  return ok(c, found);
});

userRoutes.post("/:id/toggle-status", requireRole("admin"), async (c) => {
  const id = c.req.param("id");
  const db = createDb(c.env.DB);
  const [found] = await db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1);
  if (!found) return fail(c, "User not found", 404);

  const nextStatus = !found.isActive;
  await db
    .update(schema.user)
    .set({ isActive: nextStatus, updatedAt: new Date() })
    .where(eq(schema.user.id, id));

  return ok(c, { id, isActive: nextStatus }, "User status toggled");
});

userRoutes.delete("/:id", requireRole("admin"), async (c) => {
  const db = createDb(c.env.DB);
  await db.delete(schema.user).where(eq(schema.user.id, c.req.param("id")));
  return ok(c, null, "User deleted");
});
