import { createMiddleware } from "hono/factory";
import { fail } from "../lib/response";
import type { AppEnv } from "../types";

export function rateLimit(maxRequests = 120, windowSeconds = 60) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const ip = c.req.header("CF-Connecting-IP") ?? "local";
    const key = `rl:${ip}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;
    const currentRaw = await c.env.KV.get(key);
    const current = currentRaw ? Number.parseInt(currentRaw, 10) : 0;

    if (current >= maxRequests) {
      return fail(c, "Too many requests, please try again later", 429);
    }

    c.executionCtx.waitUntil(
      c.env.KV.put(key, String(current + 1), { expirationTtl: windowSeconds + 5 })
    );
    await next();
  });
}
