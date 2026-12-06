export function isForbiddenError(error: unknown): boolean {
	const e = error as
		| { response?: { status?: number }; status?: number }
		| null
		| undefined;
	return (e?.response?.status ?? e?.status) === 403;
}
