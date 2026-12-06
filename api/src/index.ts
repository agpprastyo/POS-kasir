import { Hono } from "hono";
import { cors } from "hono/cors";
import { handleScheduled } from "./cron";
import { OrderSyncDO } from "./durable-objects/OrderSyncDO";
import { createAuth } from "./lib/betterAuth";
import { fail } from "./lib/response";
import { healthRoutes } from "./routes/health";
import type { AppEnv } from "./types";

const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const origin = c.env.CORS_ORIGIN || "*";
  const middleware = cors({
    origin,
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
    credentials: true,
  });
  return middleware(c, next);
});

app.onError((err, c) => {
  console.error(JSON.stringify({ event: "unhandled_error", message: err.message }));
  return fail(c, "Internal server error", 500);
});

// Better Auth handler (/api/auth/*)
app.on(["POST", "GET"], "/api/auth/*", (c) => {
  const auth = createAuth(c.env);
  return auth.handler(c.req.raw);
});

app.route("/", healthRoutes);

export { OrderSyncDO };

export default {
  fetch: app.fetch,
  scheduled: handleScheduled,
};
