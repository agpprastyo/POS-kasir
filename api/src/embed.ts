// Stable entrypoint for a host Worker that embeds this API. Re-exports only: importing it
// must stay side-effect free (no app instance, no I/O). Contract: docs/embedding.md.
export { type CreateAppOptions, createApp } from "./app";
export { handleScheduled } from "./cron";
export { OrderSyncDO } from "./durable-objects/OrderSyncDO";
export type { EmailMessage, SendEmail } from "./lib/emailTemplates";
export {
	assertWithinLimit,
	can,
	FEATURE_KEYS,
	type FeatureKey,
	LIMIT_KEYS,
	type LimitKey,
	limitOf,
	requireFeature,
	type WorkspaceFeatures,
} from "./lib/features";
export type { AppEnv, AuthUser, WorkerEnv } from "./types";
