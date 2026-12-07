import type { Envelope, ErrorEnvelope } from "@pos-kasir/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export function ok<T>(
	c: Context,
	data: T,
	message = "Success",
	status: ContentfulStatusCode = 200,
) {
	const body: Envelope<T> = { success: true, message, data };
	return c.json(body, status);
}

export function created<T>(c: Context, data: T, message = "Created") {
	return ok(c, data, message, 201);
}

export function fail(
	c: Context,
	message: string,
	status: ContentfulStatusCode = 400,
	details?: unknown,
) {
	const body: ErrorEnvelope = {
		success: false,
		message,
		...(details !== undefined ? { details } : {}),
	};
	return c.json(body, status);
}
