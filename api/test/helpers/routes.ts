/// <reference types="vite/client" />
import type { Permission } from "@pos-kasir/shared";
import appSrc from "../../src/app.ts?raw";

type Entry = { method: string; path: string; handler: unknown };
type Sub = { routes: Entry[] };

/** One `requirePermission(a, b)` call: the caller needs any one of them. A route needs every clause. */
export type Clause = readonly Permission[];

// Route tables come from the real sub-apps (`.routes`) and the mount paths parsed from src/app.ts,
// so a new route cannot slip in unlisted and the required keys are the ones the middleware enforces.
const mods = import.meta.glob<Record<string, unknown>>(
	"../../src/routes/*.ts",
	{
		eager: true,
	},
);
export const subApps = new Map<string, Sub>();
for (const m of Object.values(mods))
	for (const [name, v] of Object.entries(m))
		if (v && typeof v === "object" && "routes" in v)
			subApps.set(name, v as Sub);

export const mounts = [
	...appSrc.matchAll(/app\.route\("([^"]+)", (\w+)\)/g),
].map((m) => [m[1] as string, m[2] as string] as const);
export { appSrc };

const join = (a: string, b: string) =>
	(a === "/" ? "" : a) + (b === "/" ? (a === "/" ? "/" : "") : b);

const toRegExp = (pattern: string) =>
	new RegExp(
		`^${pattern
			.replace(/[.+?^${}()|[\]\\]/g, "\\$&")
			.replace(/:\w+/g, "[^/]+")
			.replace(/\*/g, ".*")}$`,
	);

const requiresOf = (h: unknown): Clause | undefined =>
	(h as { requires?: Clause }).requires;

export type RouteInfo = {
	key: string;
	method: string;
	path: string;
	clauses: Clause[];
};

/**
 * Every endpoint (not `use(...)` middleware) with the `requirePermission` clauses that run before it:
 * the route's own middleware plus `use(...)` middleware registered earlier in the same router.
 */
export const routes: RouteInfo[] = [];
for (const [prefix, name] of mounts) {
	const entries = subApps.get(name)?.routes ?? [];
	const lastIdx = new Map<string, number>();
	entries.forEach((e, i) => {
		if (e.method !== "ALL") lastIdx.set(`${e.method} ${e.path}`, i);
	});
	for (const [local, last] of lastIdx) {
		const [method, path] = local.split(" ") as [string, string];
		const concrete = path.replace(/:\w+/g, "x");
		const clauses: Clause[] = [];
		entries.slice(0, last + 1).forEach((e) => {
			const hit =
				e.method === "ALL"
					? toRegExp(e.path === "*" ? "*" : e.path).test(concrete)
					: e.method === method && e.path === path;
			const req = hit ? requiresOf(e.handler) : undefined;
			if (req && !clauses.some((c) => c.join() === req.join()))
				clauses.push(req);
		});
		const full = join(prefix, path);
		routes.push({ key: `${method} ${full}`, method, path: full, clauses });
	}
}

export const routeByKey = new Map(routes.map((r) => [r.key, r]));

/** True when `perms` satisfies every clause (each clause: any one of its keys). */
export const satisfies = (
	perms: readonly string[],
	clauses: readonly Clause[],
) => clauses.every((c) => c.some((p) => perms.includes(p)));

/** Clauses of a route given as `"METHOD /api/v1/..."`; throws when the route does not exist so a stale key goes red. */
export function clausesOf(key: string): Clause[] {
	const r = routeByKey.get(key);
	if (!r) throw new Error(`no such route: ${key}`);
	return r.clauses;
}
