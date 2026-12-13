export const API_BASE = (import.meta.env.VITE_API_BASE as string) ?? "";

/** `v1.2.3` label for a raw version (tag with or without `v`); empty/`dev` stays `dev`. */
export function formatAppVersion(raw?: string | null): string {
	const v = raw?.trim().replace(/^v/i, "");
	return !v || v === "dev" ? "dev" : `v${v}`;
}

/**
 * Deployed app version. Deploy injects `VITE_APP_VERSION` from the `v*` tag
 * (or `dev` on staging); local builds fall back to `web/package.json` via
 * vite.config `define`.
 */
export const APP_VERSION_LABEL = formatAppVersion(
	import.meta.env.VITE_APP_VERSION as string | undefined,
);

export function buildUrl(path: string) {
	const base = API_BASE.replace(/\/$/, "");
	return base ? `${base}${path.startsWith("/") ? path : `/${path}`}` : path;
}
