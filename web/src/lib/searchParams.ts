// Plain search-param validators for route stubs. A zod schema in a route file
// lands in the initial chunk (~50 KB gzip); these keep validateSearch zod-free.
// ponytail: helpers only cover scalar/enum/default cases seen in routes;
// upgrade to a real parser when a param needs coercion or nested shapes.
export const numSearch = (
	v: unknown,
	def: number,
	min?: number,
	max?: number,
): number =>
	typeof v === "number" &&
	Number.isFinite(v) &&
	(min === undefined || v >= min) &&
	(max === undefined || v <= max)
		? v
		: def;

export const optNumSearch = (v: unknown): number | undefined =>
	typeof v === "number" && Number.isFinite(v) ? v : undefined;

export const strSearch = (v: unknown): string | undefined =>
	typeof v === "string" ? v : undefined;

export const enumSearch = <T extends string>(
	v: unknown,
	values: readonly T[],
	def: T,
): T => (values.includes(v as T) ? (v as T) : def);

export const optEnumSearch = <T extends string>(
	v: unknown,
	values: readonly T[],
): T | undefined => (values.includes(v as T) ? (v as T) : undefined);
