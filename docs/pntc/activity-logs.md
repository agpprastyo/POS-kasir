# PNTC: Activity Logs (API and web)

Covers activity log coverage, `GET /activity-logs` paging, filters and text search (#191), and failed login rows (#104 stage 1, follow-up of #102). Web filters and server paging are stage 2 (`LOG-W*`). Automated in `api/test/activity-log.test.ts` (API), `web/src/lib/api/adapters.test.ts` and `web/tests/e2e/activity-logs.spec.ts` (web).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| LOG-P01 | Positive | Order status change and refund | `POST /orders/:id/update-status` `{status: "ready"}`; as `manager` `{status: "refunded"}` on a paid order | `200`; exactly one `UPDATE` / `ORDER` row each, `details` has `orderNumber`, `from`, `to` (`cancelled` via this route logs `CANCEL`) |
| LOG-P02 | Positive | Midtrans webhook and Snap token | Valid signed `settlement` notification; `POST /orders/:id/pay/midtrans` | One `PROCESS_PAYMENT` / `ORDER` row each (`details.via`: `midtrans-notification` with `userId` null, `midtrans-snap`). A repeated notification on a paid order writes no second row |
| LOG-P03 | Positive | Product restore and image upload | `POST /products/trash/:id/restore`; `POST /products/:id/image` | One `UPDATE` / `PRODUCT` row each (`details.restored: true`, `details.fields: ["imageUrl"]`) |
| LOG-P04 | Positive | Logo upload | `POST /settings/branding/logo` as `admin` | One `UPDATE` / `SETTINGS` row, `entityId` `logo`, `details.logo: "uploaded"` |
| LOG-P13 | Positive | Settings change details | `PUT /settings/branding` adding, then removing `app_logo`; `PUT /settings/printer` with new keys; `POST /settings/branding/logo` | `UPDATE` / `SETTINGS` row with `details.fields` = changed keys; `logo: "set"` / `"removed"` when `app_logo` changes; `logo: "uploaded"` for the upload |
| LOG-P05 | Positive | Shift open and close | `POST /shifts/start`, `POST /shifts/end` | `CREATE` / `SHIFT` row (`startingCash`), then `UPDATE` / `SHIFT` row (`status`, `expectedCash`, `endingCash`); `entityId` is the shift id |
| LOG-P06 | Positive | DELETE with a real row | `DELETE /products/:id`, `/categories/:id`, `/users/:id` for existing ids | `200`; exactly one `DELETE` row each |
| LOG-P07 | Positive | Legacy list (no `page`, no `limit`) | `GET /activity-logs` as `admin`, no paging params (what the web sends until stage 2) | `200`; same as before: newest 100 rows (`limit` 100, `page` 1), `total` = all rows (120 seeded gives 100 returned, total 120); envelope keeps `success`, `message`, `data`. Filters still apply |
| LOG-P11 | Positive | New paging defaults | `?page=2` only; `?limit=5` only | `limit` 20 when only `page` is given; `page` 1 when only `limit` is given; max `limit` 100 |
| LOG-P08 | Positive | Paging beyond 100 rows | 120 seeded rows; `?page=1..3&limit=50`, `?page=2&limit=100`, `?page=9999` | Pages do not overlap and reach the oldest row; page past the end gives `data: []` with the real `total` |
| LOG-P09 | Positive | Filters | `?actionType=`, `?entityType=`, `?userId=`, `?from=&to=` (date `2030-01-01` = whole UTC day, or ISO datetime), and all combined | Only matching rows; `total` counts the filtered set |
| LOG-P10 | Positive | Failed login row | Wrong password for a known email; unknown email; same `CF-Connecting-IP` | Both answer the same `401` body; one `LOGIN_FAILED` / `USER` row each, `entityId` `login`, `userId` null; `details` is `{ip, failedLastHour}` and the counter rises per IP (another IP starts at 1) |
| LOG-P12 | Positive | Text search | `?search=` with a part of `entityId`, `actionType`, `entityType`, `details` or the user name, in any letter case; combined with other filters | Only rows where at least one field contains the text (case-insensitive); `total` counts the filtered set; `%`, `_` and `\` match only themselves (`50_` does not match `50xoff`); blank/whitespace `search` is ignored |
| LOG-P14 | Positive | Create order, cash payment, cancel | `POST /orders`, `POST /orders/:id/pay/manual`, `POST /orders/:id/cancel` | One `CREATE` / `ORDER` row (`userId` = cashier, `details.netTotal`), one `PROCESS_PAYMENT` row, one `CANCEL` row each |
| LOG-P15 | Positive | Cash-in / cash-out | `POST /shifts/cash-transaction` with a valid body | One `CREATE` / `SHIFT` row (`entityId` = shift id; `shiftId`, `type`, `amount`, `category` only, no description); none for an invalid payload (`400`) or no open shift (`404`) |
| LOG-P16 | Positive | Successful login row | Valid `POST /api/auth/sign-in/email` | One `LOGIN_SUCCESS` / `USER` row, `entityId` = user id, `details` null; row holds no password, token or email |
| LOG-N01 | Negative | Missing id on mutations | `update-status` / `pay/midtrans` / `restore` / `image` / `DELETE` on an unknown id | `404` (image upload keeps its old `200`), no activity row |
| LOG-N02 | Negative | DELETE twice | `DELETE /products/:id` again for an item already in trash | `404`; still exactly one `DELETE` row |
| LOG-N03 | Negative | Rejected mutation | Invalid transition (`400`), cashier refund (`403`), shift start while one is open (`400`), shift end without one (`404`), bad logo file (`400`), Midtrans down (`502`) | No activity row |
| LOG-N04 | Negative | Bad query params | `page=0`, `page=x`, `limit=0`, `limit=101`, `limit=1.5`, `from=yesterday`, `to=2030-13-45`, `from` after `to`, lowercase or spaced `actionType` / `entityType`, empty `userId` | `400 Validation error` with `details.fieldErrors` |
| LOG-N09 | Negative | Search too long or no match | `search` of 101 characters; `search=nomatch-xyz` | `400 Validation error`; no match gives `200`, `data: []`, `total` 0 |
| LOG-N10 | Negative | Settings no change / no secrets | `PUT /settings/branding` or `/printer` with the stored values again; invalid printer body | No new activity row (no empty `fields`); `details` never holds the logo URL or any value, only key names |
| LOG-N11 | Negative | Rejected order create, payment, cancel | Insufficient stock (`409`), empty items (`400`), cash below total (`400`), unknown order cancel (`404`), cashier cancels a paid order (`403`), cancel twice (`400`) | No activity row for the failed call; exactly one `CANCEL` row after the successful manager cancel |
| LOG-N12 | Negative | Failed login writes no `LOGIN_SUCCESS` | Wrong password for a known user | `401`; no `LOGIN_SUCCESS` row |
| LOG-N05 | Negative | RBAC | `manager` or no session on `GET /activity-logs` | `403` / `401` |
| LOG-N06 | Negative | Failed login leaks nothing | Inspect the `LOGIN_FAILED` row after a login with a known and an unknown email and a distinctive password | Row has no email, no email hash, no password; unknown and known email rows are indistinguishable |
| LOG-N07 | Negative | Log insert fails | Rename `activity_logs` and sign in with a wrong password | Still `401`; only an `activity_log_failed` console line, no email or password in it |
| LOG-N08 | Negative | Checkout hot path | `POST /orders`, `POST /orders/:id/pay/manual` | No extra awaited query: `logActivity` stays fire-and-forget (`waitUntil`) |
| LOG-W01 | Positive | Server paging | As `admin`, open `/id/activity-logs?page=2&limit=20` with 120 rows | Request carries `page=2&limit=20`; rows 21-40 shown; pager reads "Halaman 2 dari 6" from `total`; no client-side slicing |
| LOG-W02 | Positive | Pager beyond 100 rows | `?page=5&limit=20`, click Selanjutnya | URL becomes `page=6`, 20 rows ending at row 120, Selanjutnya disabled |
| LOG-W03 | Positive | Entity filter SHIFT | Pick entity `Shift` | URL has `entity_type=SHIFT`; request sends `entityType=SHIFT`; only SHIFT rows; labels exist in `id` and `en` for `CUSTOMER`, `SETTINGS`, `SHIFT` |
| LOG-W04 | Positive | Action filter LOGIN_FAILED | Pick action `Login gagal` | URL has `action_type=LOGIN_FAILED`; only those rows |
| LOG-W05 | Positive | Filter change resets page | On page 3, change any filter | URL goes to `page=1`; pager recomputed from the filtered `total` |
| LOG-W06 | Positive | Date range | `start_date` / `end_date` in URL | Request sends `from` / `to` (`YYYY-MM-DD`, whole UTC day) |
| LOG-W09 | Positive | Server search | Type `ENT-119` in the search box on page 3 | Request carries `search=ENT-119`; URL goes to `page=1`; only matching rows, also from pages not loaded before (no client-side filtering) |
| LOG-W17 | Positive | Action filter DOWNLOAD (#475) | Pick action `Unduh` (`Download` in `en`) | URL has `action_type=DOWNLOAD`; request sends `actionType=DOWNLOAD`; only those rows; drawer badge and table cell read the label, not raw `DOWNLOAD` (same keys: `activity_logs.actions.*` in `id` and `en`, list `ACTIVITY_ACTIONS` matches the shared enum) |
| LOG-W10 | Negative | Search without match | `?search=zzz-none` | "Tidak ada hasil." row |
| LOG-W07 | Negative | Empty result | No rows (or a filter that matches none) | "Tidak ada hasil." row; pager "Halaman 1 dari 1" |
| LOG-W08 | Negative | Server `400` | `GET /activity-logs` answers `400 Validation error` | Exactly one error toast; no raw crash page |
| LOG-P17 | Positive | User options for the filter | `GET /activity-logs/users?q=&limit=` as a custom role holding only `activity_log.view` (`GET /users` answers `403` for it) | `200`, rows hold only `id`, `name`, `email`; `q` matches name or email in any letter case, `%` and `_` match only themselves; `limit` caps rows (default 20, max 50) |
| LOG-N13 | Negative | User options guarded | `GET /activity-logs/users` as `cashier`; without session; `limit=0`, `limit=51`, `q` of 101 characters | `403`; `401`; `400 Validation error` |
| LOG-W11 | Positive | User combobox | Open the user filter, type part of a user name or email, pick the user | Options show name and email; request carries `userId`; URL has `user_id`; "Semua pengguna" row resets it; combobox shows the name after reload |
| LOG-W12 | Positive | Clear filters button | Set any filter, click "Hapus Filter" inside the filter bar | URL back to `page=1&limit=10`, no filter; all filter controls reset |
| LOG-W13 | Negative | No clear button by default | Open the page with no filters (a non-default `page` or `limit` alone does not count) | No "Hapus Filter" button in the header or the filter bar |
| LOG-W14 | Positive | Details drawer | Click the details button of a row, then press Esc | Right-side drawer shows time (local and relative), user name and email, action and entity badges, entity id and `details` as a key/value list (nested values collapsed, HTML shown as text); Esc closes and focus returns to that row's details button |
| LOG-W15 | Positive | Row click | Click anywhere on a row | Same drawer opens |
| LOG-W16 | Positive | Copy raw JSON | Click "Salin JSON" in the drawer | Raw `details` JSON lands on the clipboard, success toast |
| LOG-N15 | Negative | Null details | Open a row with `details` null; or `{}` | "Tidak ada detail tambahan"; no copy button |
| LOG-N14 | Negative | Malformed details | Open a row whose `details` is `{not json` | Malformed text shown as stored in a block, no crash, page still usable |
