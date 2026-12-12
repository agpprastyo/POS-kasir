interface Fetcher {
	fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface Env {
	API: Fetcher;
	ASSETS: Fetcher;
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname.startsWith("/api/")) {
			return env.API.fetch(request);
		}
		const res = await env.ASSETS.fetch(request);
		if (url.pathname !== "/sw.js") return res;
		// Browsers must revalidate the service worker on every load, or a new version never installs.
		const sw = new Response(res.body, res);
		sw.headers.set("Cache-Control", "no-cache");
		return sw;
	},
};
