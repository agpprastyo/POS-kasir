import { errorEnvelope } from "@pos-kasir/shared";

export function isForbiddenError(error: unknown): boolean {
	const e = error as
		| { response?: { status?: number }; status?: number }
		| null
		| undefined;
	return (e?.response?.status ?? e?.status) === 403;
}

/** Pesan dari envelope error API (`{ success: false, message }`), bila ada. */
export function apiErrorMessage(error: unknown): string | undefined {
	const data = (error as { response?: { data?: unknown } } | null)?.response
		?.data;
	const parsed = errorEnvelope.safeParse(data);
	return parsed.success ? parsed.data.message : undefined;
}
