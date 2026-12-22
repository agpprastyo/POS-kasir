import { HttpError } from "./http";

export function isForbiddenError(error: unknown): boolean {
	const e = error as
		| { response?: { status?: number }; status?: number }
		| null
		| undefined;
	return (e?.response?.status ?? e?.status) === 403;
}

/** Pesan dari envelope error API (`{ success: false, message }`), bila ada. */
// Structural check instead of the shared zod envelope: this module is imported
// by the router, so a zod parse here would pull zod into the initial chunk.
export function apiErrorMessage(error: unknown): string | undefined {
	const data = (error as { response?: { data?: unknown } } | null)?.response
		?.data as { success?: unknown; message?: unknown } | null | undefined;
	return data?.success === false && typeof data.message === "string"
		? data.message
		: undefined;
}

/** Machine code from the error envelope (`details.code`), e.g. `SHIFT_REQUIRED`. */
export function apiErrorCode(error: unknown): string | undefined {
	const code = (
		(error as { response?: { data?: unknown } } | null)?.response?.data as {
			details?: { code?: unknown } | null;
		} | null
	)?.details?.code;
	return typeof code === "string" ? code : undefined;
}

/** Request never reached the server (offline, DNS, refused): HttpError without a response. */
export const isNetworkError = (error: unknown): boolean =>
	error instanceof HttpError && !error.response;
