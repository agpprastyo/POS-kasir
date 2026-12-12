# Offline App Shell (#244 stage 1, #316)

Service worker `web/sw/sw.js` (design: `docs/offline-mode.md`, option B). Precaches the build assets and serves the cached shell for navigations when the network is down. `/api/*` is never cached at this stage.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| OFFL-P01 | Positive | Reload offline after one online visit | Open the app online, wait for the service worker, go offline, reload | App shell renders with the "Offline" indicator, not a browser error page |
| OFFL-N01 | Negative | Page needing live data while offline | Reload a dashboard page offline | Clear offline message ("Halaman ini butuh koneksi..."), not a blank screen or generic error |
| OFFL-N02 | Negative | API responses cached by the service worker | Use the app online, list the service worker caches | No `/api/*` entry in any cache |
| OFFL-N03 | Negative | New version stuck on the old cache | Deploy a new build | `/sw.js` is served with `Cache-Control: no-cache`; the cache name carries a per-build hash, the new worker calls `skipWaiting`, and `activate` deletes older caches |
