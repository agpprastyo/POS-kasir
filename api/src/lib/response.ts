import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export function ok<T>(c: Context, data: T, message = "Success", status: ContentfulStatusCode = 200) {
  return c.json({ success: true, message, data }, status);
}

export function created<T>(c: Context, data: T, message = "Created") {
  return ok(c, data, message, 201);
}

export function fail(c: Context, message: string, status: ContentfulStatusCode = 400, details?: unknown) {
  return c.json(
    {
      success: false,
      message,
      ...(details !== undefined ? { details } : {}),
    },
    status
  );
}
