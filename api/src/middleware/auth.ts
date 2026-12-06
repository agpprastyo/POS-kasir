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

  if ((session.user as { isActive?: boolean }).isActive === false) {
    return fail(c, "Forbidden: account is deactivated", 403);
  }

  const rawRole = session.user.role;
  if (typeof rawRole !== "string" || !(rawRole in ROLE_RANK)) {
    return fail(c, "Forbidden: invalid user role", 403);
  }
  const role = rawRole as UserRole;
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
    const rank = ROLE_RANK[user.role];
    if (rank === undefined || rank < ROLE_RANK[minRole]) {
      return fail(c, `Forbidden: requires ${minRole} role`, 403);
    }
    await next();
  });
}
