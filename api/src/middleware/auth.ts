import { createMiddleware } from "hono/factory";
import { createAuth } from "../lib/betterAuth";
import { fail } from "../lib/response";
import type { AppEnv, UserRole } from "../types";

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.env.BETTER_AUTH_SECRET) {
    return fail(c, "Server misconfigured: BETTER_AUTH_SECRET missing", 500);
  }

  const auth = createAuth(c.env);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session?.user) {
    return fail(c, "Unauthorized: invalid or missing session", 401);
  }

  const role = (session.user.role as UserRole | undefined) ?? "cashier";
  c.set("user", {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role,
    image: session.user.image,
  });
  await next();
});

const ROLE_RANK: Record<UserRole, number> = {
  cashier: 1,
  manager: 2,
  admin: 3,
};

export function requireRole(minRole: UserRole) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    if (!user) {
      return fail(c, "Unauthorized", 401);
    }
    if (ROLE_RANK[user.role] < ROLE_RANK[minRole]) {
      return fail(c, `Forbidden: requires ${minRole} role`, 403);
    }
    await next();
  });
}
