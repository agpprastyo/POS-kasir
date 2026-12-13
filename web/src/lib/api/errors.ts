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

/** Request never reached the server (offline, DNS, refused): axios error without a response. */
export function isNetworkError(error: unknown): boolean {
	const e = error as
		| { isAxiosError?: boolean; response?: unknown }
		| null
		| undefined;
	return !!e?.isAxiosError && !e.response;
}
