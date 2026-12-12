// App shell service worker (#316). vite.config.ts injects VERSION and ASSETS at build time.
const CACHE = "pos-shell-__VERSION__";
const ASSETS = ["__ASSETS__"].map((f) => `/assets/${f}`);
const SHELL = "/";

self.addEventListener("install", (e) =>
	e.waitUntil(
		caches
			.open(CACHE)
			.then((c) =>
				c.addAll([new Request(SHELL, { cache: "reload" }), ...ASSETS]),
			)
			.then(() => self.skipWaiting()),
	),
);

self.addEventListener("activate", (e) =>
	e.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(
					keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
				),
			)
			.then(() => self.clients.claim()),
	),
);

self.addEventListener("fetch", (e) => {
	const req = e.request;
	const url = new URL(req.url);
	// ponytail: /api/* is never cached until the offline queue stage (#244).
	if (
		req.method !== "GET" ||
		url.origin !== self.location.origin ||
		url.pathname.startsWith("/api/")
	)
		return;
	if (req.mode === "navigate") {
		e.respondWith(
			fetch(req).catch(() => caches.match(SHELL, { ignoreVary: true })),
		);
	} else if (url.pathname.startsWith("/assets/")) {
		e.respondWith(
			caches.match(req, { ignoreVary: true }).then(
				(hit) =>
					hit ||
					fetch(req).then((res) => {
						// SPA fallback answers a missing chunk with index.html: never store that.
						if (res.ok && !res.headers.get("content-type")?.includes("html")) {
							const copy = res.clone();
							caches.open(CACHE).then((c) => c.put(req, copy));
						}
						return res;
					}),
			),
		);
	}
});
