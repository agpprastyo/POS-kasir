import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";
import { fail } from "./response";

export const FEATURE_KEYS = [
	"reports.export",
	"reports.advanced",
	"rbac.custom_roles",
	"backup.restore",
	"activity_log",
] as const;
export const LIMIT_KEYS = ["products", "users"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type LimitKey = (typeof LIMIT_KEYS)[number];

export interface WorkspaceFeatures {
	flags?: Partial<Record<FeatureKey, boolean>>; // missing key = allowed
	limits?: Partial<Record<LimitKey, number>>; // missing key = unlimited
}

export type WorkspaceFeaturesResolver = (
	workspaceId: string,
	c: Context<AppEnv>,
) => WorkspaceFeatures | Promise<WorkspaceFeatures>;

const RESOLVER_TIMEOUT_MS = 2000;
const DEFAULTS: WorkspaceFeatures = {};

/** Resolved once per request, only when a helper runs after `requireAuth` set `workspaceId`; any failure falls back to defaults. */
function load(c: Context<AppEnv>): Promise<WorkspaceFeatures> {
	const cached = c.get("workspaceFeaturesMemo");
	if (cached) return cached;
	const resolver = c.get("workspaceFeaturesResolver");
	const workspaceId = c.get("workspaceId");
	if (!resolver || !workspaceId) return Promise.resolve(DEFAULTS);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error("timeout")), RESOLVER_TIMEOUT_MS);
	});
	const memo = Promise.race([(async () => resolver(workspaceId, c))(), timeout])
		.then((r) => (r && typeof r === "object" ? r : DEFAULTS))
		.catch(() => {
			console.error("workspaceFeatures resolver failed; using defaults");
			return DEFAULTS;
		})
		.finally(() => clearTimeout(timer));
	c.set("workspaceFeaturesMemo", memo);
	return memo;
}

export async function can(c: Context<AppEnv>, key: FeatureKey) {
	return (await load(c)).flags?.[key] !== false;
}

export async function limitOf(c: Context<AppEnv>, key: LimitKey) {
	const v = (await load(c)).limits?.[key];
	return typeof v === "number" && !Number.isNaN(v) ? v : undefined;
}

export function requireFeature(key: FeatureKey): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		if (!(await can(c, key))) {
			return fail(c, "Feature not available", 403, {
				code: "feature_disabled",
				feature: key,
			});
		}
		await next();
	};
}

export async function assertWithinLimit(
	c: Context<AppEnv>,
	key: LimitKey,
	currentCount: number,
): Promise<Response | null> {
	const max = await limitOf(c, key);
	if (max === undefined || currentCount < max) return null;
	return fail(c, "Limit reached", 403, { code: "limit_reached", limit: key });
}
