const DEFAULT_API_BASE = "/api/v1";

/** Derive the WebSocket URL from the same API base the REST client uses. */
export function buildWsUrl(
	apiBase: string | undefined,
	origin: string,
): string {
	const url = new URL(apiBase || DEFAULT_API_BASE, origin);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	url.pathname = `${url.pathname.replace(/\/+$/, "")}/ws`;
	url.search = "";
	url.hash = "";
	return url.toString();
}
