import { createMiddleware } from "hono/factory";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

export const requireIdempotency = createMiddleware<AppEnv>(async (c, next) => {
  const key = c.req.header("Idempotency-Key");
  if (!key) {
    return fail(c, "Idempotency-Key header is required", 400);
  }

  const cacheKey = `idem:${c.req.method}:${c.req.path}:${key}`;
  const cached = await c.env.KV.get(cacheKey);
  if (cached) {
    const parsed = JSON.parse(cached) as { status: number; body: unknown };
    return c.json(parsed.body, parsed.status as 200 | 201);
  }

  await next();

  if (c.res.status >= 200 && c.res.status < 300) {
    const cloned = c.res.clone();
    const body = await cloned.json().catch(() => null);
    if (body !== null) {
      c.executionCtx.waitUntil(
        c.env.KV.put(cacheKey, JSON.stringify({ status: c.res.status, body }), {
          expirationTtl: 86_400,
        })
      );
    }
  }
});
