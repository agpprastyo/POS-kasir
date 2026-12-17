# Offline App Shell (#244 stage 1, #316) + Catalog Cache (#244 stage 2, #317) + Sync Queue (#318 part 2a, #451)

Service worker `web/sw/sw.js` (design: `docs/offline-mode.md`, option B). Precaches the build assets and serves the cached shell for navigations when the network is down. `/api/*` is never cached by the service worker; stage 2 caches only catalog GET payloads (products, categories, payment methods, customers) in IndexedDB (`web/src/offline/catalog-cache.ts`), read-only, with a data-age marker.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| OFFL-P01 | Positive | Reload offline after one online visit | Open the app online, wait for the service worker, go offline, reload | App shell renders with the "Offline" indicator, not a browser error page |
| OFFL-N01 | Negative | Page needing live data while offline | Reload a dashboard page offline | Clear offline message ("Halaman ini butuh koneksi..."), not a blank screen or generic error |
| OFFL-N02 | Negative | API responses cached by the service worker | Use the app online, list the service worker caches | No `/api/*` entry in any cache |
| OFFL-N03 | Negative | New version stuck on the old cache | Deploy a new build | `/sw.js` is served with `Cache-Control: no-cache`; the cache name carries a per-build hash, the new worker calls `skipWaiting`, and `activate` deletes older caches |
| OFFL-P02 | Positive | Cached catalog shown offline with data-age marker | Open the cashier page online so the catalog loads, go offline (`context.setOffline`), reload | Products render read-only with a "Data per <date-time>" marker; no empty-catalog message |
| OFFL-N04 | Negative | Empty catalog cache (never online) | Block the catalog API before the first visit, go offline, open the cashier page | Clear "Belum ada katalog tersimpan di perangkat ini" message, no blank product grid |
| OFFL-N05 | Negative | Catalog data stale past the 24 h limit | Age the cached catalog entry past 24 hours, go offline, reload the cashier page | Products still render, with a stale warning ("Data lama per <date-time>...") |
| OFFL-P03 | Positive | Queue count shown and synced by manual retry | Put one entry in the outbox, block the API, reload; go offline, then online; unblock the API and press `Sinkronkan sekarang` | Indicator shows `Belum tersinkron: 1` (plus `Offline` while offline, no retry button then); after retry the entry is sent as `POST /orders` + `pay/manual` and the count disappears; syncs also fire on app load, `online`, and tab visible (E2E + Vitest `queue.test.ts`) |
| OFFL-N06 | Negative | Triggers fire together or after a successful sync | `online`, tab visible, and manual retry at once; reload after sync | One run shared (one session lookup, one processor run); after sync the reload sends nothing, one order exists (no duplicate) |
| OFFL-N07 | Negative | Sync failure | Server unreachable or answers 5xx for a queued entry | Entry stays queued, count unchanged, retry timer armed (>= 2 s, backoff from the processor); no timer while offline (the `online` event is the trigger); 401 stops sync without a timer and keeps the queue |
