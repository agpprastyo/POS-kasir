# PNTC: Products, Categories & Stock/Inventory

Covers product/category catalog, CRUD permissions, and atomic oversell prevention.

## Products & Categories

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PROD-P01 | Positive | List active products & categories | Open `/id/order` as `cashier` or `admin` | Active products and categories render with prices and stock |
| PROD-P02 | Positive | Create/update product & category | `admin` or `manager` submits valid product/category payload | Returns `201`/`200`; item appears in catalog |
| PROD-P03 | Positive | Product list reads Worker response shape | Open `/id/product` and `/id/order` after seeding 4 products; `GET /api/v1/products` returns flat camelCase `data: [...]` | Web adapts the array (client-side search/category filter/pagination); all 4 products render |
| PROD-P04 | Positive | Create product from the UI keeps category and cost price | Open `/id/product`, `Tambah Produk`, fill name, pick a category, price `7000`, cost price `2500`, stock `20`, save | `POST /products` body is `{ name, categoryId, price, costPrice, stock }` (camelCase); D1 row has `category_id` and `cost_price = 2500` |
| PROD-P05 | Positive | Edit product keeps category and cost price; saved variants are read-only | Open `Edit Produk` for a product with a saved variant, change cost price, add a new variant, save | Form preloaded with saved category and cost price; `PATCH /products/:id` body is camelCase; saved variant name and price inputs are disabled with a note (the Worker has no PATCH/option-image route, so edits would be dropped); only new variants are `POST /products/:id/options` with `{ name, additionalPrice }` (E2E `edit sends camelCase PATCH`) |
| PROD-P06 | Positive | Category is a single choice | Pick one category, then another in the form | Radio group; only the last pick is kept and sent as `categoryId` (E2E `category is a single choice`) |
| PROD-P07 | Positive | Click a product opens its detail | On `/id/product` click a card (grid) or row (list) | Opens `/id/product/:id` with name, category, price, cost price, stock, variants and stock history; the list URL's `search`, `category`, `page`, `limit`, `tab` travel in the detail URL (E2E `detail: click a card opens it`, `table row opens the detail`) |
| PROD-P08 | Positive | Edit in place from detail | On the detail page click `Edit Produk`, change the name, save | Same drawer as create (`PATCH /products/:id`); detail heading shows the new name without reload |
| PROD-P09 | Positive | Back keeps filter and page | From `/id/product?search=s&limit=1&page=2` open a product, click `Kembali ke daftar produk` | List URL has the same `search`, `limit`, `page` |
| PROD-P10 | Positive | Delete from detail with confirmation | `admin` clicks `Hapus Produk`, confirms `Ya, Hapus` | `DELETE /products/:id` sent once, returns to the list with the same filter; product gone from the list (E2E `detail: delete asks for confirmation`) |
| PROD-P11 | Positive | Trash tab keeps its own restore button | `admin` opens tab `Sampah`, clicks `Pulihkan` | `POST /products/trash/:id/restore`; no three-dot menu anywhere in the active list (grid or list view) |
| PROD-P12 | Positive | Category description (#223) | `admin`/`manager` creates or edits a category in `/id/settings` > `Kategori` with `Deskripsi` `  Camilan ringan  `; or edits it and clears the field | `POST`/`PUT /categories` body has `description: "Camilan ringan"` (trimmed) or `null` when empty; `GET /categories` and `/categories/:id` return `description`; table column `Deskripsi` shows it truncated with a `title` with the full text, `-` when null; a category created before migration `0005` reads `description: null`; `PUT` without `description` keeps the stored value (API Vitest `categories.test.ts`, E2E `categories.spec.ts`) |
| PROD-P13 | Positive | Adaptive icon-only category row actions with tooltip (#222, #437) | Open `/id/settings` > `Kategori` as `admin` at 1440, 768, 375 px | Shared `RowActions` (`web/src/components/ui/row-actions.tsx`) picks the form from the table container width (CSS container query): 1440 and 768 px = icon-only inline buttons (no visible text) with `aria-label` `Edit Detail` / `Hapus Kategori`, and hover or keyboard focus shows a tooltip with the same label (#437); 375 px = the `Buka menu` (`...`) menu with the same two items, reachable inside the viewport without horizontal scroll (Deskripsi and Dibuat columns hidden at narrow widths). Buttons are >= 44x44 px, no row or page overflow; clicking `Edit Detail` opens the edit form, `Hapus Kategori` opens the confirm dialog and confirming sends `DELETE /categories/:id` (E2E `categories.spec.ts` `row actions adapt`) |
| PROD-P14 | Positive | Upload product image (#362) | `POST /products/p-img/image` as `manager` with a valid PNG | `200`; object stored in R2 under `products/p-img-<uuid>` (served by the public `/api/v1/assets/` route on purpose: product images are public); `image_url` updated; 1 `UPDATE` / `PRODUCT` activity row |
| PROD-P15 | Positive | Cost columns are integer, indexes unique (#359 #360 #361) | Apply migration `0008_indexes_cost_int` over a DB with fractional `cost_price` / `cost_price_at_sale` | Values rounded half away from zero to integers, no rows lost, `PRAGMA foreign_key_check` empty with FK on; `idx_products_deleted_at`, `idx_product_options_deleted_at`, `idx_promotions_deleted_at` each on their own table; hot lookups use `SEARCH ... USING INDEX` (API Vitest `migration-0008.test.ts`, `query-plans.test.ts`) |
| PROD-P16 | Positive | Restore a trashed product (#416) | `POST /products/trash/:id/restore` as `admin` on a soft-deleted product | `200 Product restored`; `deleted_at` is `NULL`; exactly one `UPDATE` / `PRODUCT` activity row with `details.restored: true` (API Vitest `products.test.ts`) |
| PROD-P17 | Positive | Barcode and SKU on products (#526) | `POST`/`PATCH /products` with `barcode` `" 8991234567890 "` and `sku`; then `GET /products/:id` and `GET /products` | Both stored trimmed (max 64) and returned as `barcode`/`sku` on create, update, detail and list; rows created before migration `0010` read `null` (API Vitest `products.test.ts`) |
| PROD-P18 | Positive | Empty barcode/sku means none (#526) | `POST` with `barcode: ""` / `sku: "   "` on several products; `PATCH` `barcode: ""` on a coded one | Stored `null` (several products may have no code; unique index only covers non-null values); `PATCH` clears the code |
| PROD-P19 | Positive | Barcode lookup (#526) | `GET /products?barcode=LOOK-1` with products `LOOK-1` and `LOOK-12` | Only the exact match is returned (empty array on no match); trashed products are never returned |
| PROD-P20 | Positive | Backward-compatible pagination (#526) | `GET /products` with no `page`/`limit`; then `?page=2&limit=2`, `?limit=3`, `?page=1`, a page past the end | No params: unchanged `{ success, message, data: [...] }` with every active product. With either param: same envelope plus `total`, `page`, `limit` (defaults `page=1`, `limit=20`), ordered by name then id; past the end is `data: []` |
| PROD-N01 | Negative | `cashier` creates/deletes product | `cashier` sends `POST`/`DELETE` to products endpoint | Rejected with `403 Forbidden` |
| PROD-N02 | Negative | Invalid product payload | Negative price or missing required name/category | Rejected with `400 Bad Request` |
| PROD-N03 | Negative | Empty product list | `GET /api/v1/products` returns `data: []` | Page shows the empty state ("Tidak ada produk ditemukan."), no crash |
| PROD-N04 | Negative | Create product without a category in the UI | Fill name and price but select no category | `Simpan Produk` stays disabled (`Silakan pilih kategori`); no `POST /products` request is sent |
| PROD-N05 | Negative | Cancel delete confirmation | On detail click `Hapus Produk`, then `Batal` | Dialog closes; no `DELETE` request is sent; stays on detail |
| PROD-N06 | Negative | `manager` on detail | `manager` opens `/id/product/:id` | `Edit Produk` visible, `Hapus Produk` hidden (`DELETE /products/{id}` is admin-only in `rbacRules.ts`) |
| PROD-N07 | Negative | `cashier` opens detail URL | `cashier` visits `/id/product/:id` directly | Redirected to `/id/forbidden` (route guard, same as `/id/product`) |
| PROD-N08 | Negative | Unknown product id | Open `/id/product/nope` | `GET /products/nope` returns `404`; page shows "Produk tidak ditemukan" with a back link, no crash |
| PROD-N09 | Negative | Category description longer than 200 chars (#223) | Type 201 characters in `Deskripsi`, or `POST`/`PUT /categories` with a 201-char or non-string `description` | UI input stops at 200 characters (`maxLength`), so the sent body never exceeds 200 (E2E `description input is capped at 200 chars`); API returns `400 Bad Request` and the stored value is unchanged; exactly 200 chars is accepted |
| PROD-N10 | Negative | Cancel category delete from an inline button (#222) | Click inline icon-only `Hapus Kategori`, then `Batal` | Dialog closes, no `DELETE /categories/:id` request, row stays (E2E `cancel delete sends no request`) |
| PROD-N11 | Negative | Empty category name shows a localized message (#300) | Open `/id/settings` > `Kategori`, `Tambah Kategori`, type then clear `Nama` | Alert reads `Nama kategori wajib diisi` (not raw zod English); `Simpan Perubahan` stays disabled; no `POST /categories` request is sent (Vitest `categoryFormSchema.test.ts`) |
| PROD-N12 | Negative | Image upload for a missing or soft-deleted product (#362) | `POST /products/p-none/image` and `/products/<trashed id>/image` as `manager` | `404 Product not found`; existence is checked before R2, so no `R2.put` and no `activity_logs` row |
| PROD-N13 | Negative | DB update fails after the R2 upload (#362) | `image_url` update throws (or the product is deleted meanwhile) | Uploaded R2 object is deleted (no orphan); error propagates (`500`) or `404`; no activity row |
| PROD-N14 | Negative | Image upload without a session (#362) | `POST /products/p-img/image` with no cookie | `401`; nothing stored in R2 |
| PROD-N15 | Negative | Decimal cost price (#361) | `POST`/`PATCH /products` with `costPrice: 2500.5` | `400 Validation error`; nothing stored (the web input only accepts digits) |
| PROD-N16 | Negative | Unknown or non-positive `categoryId` on product create/update (#420) | `POST /products` and `PATCH /products/:id` with `categoryId: 99999` (or `0`) | `400` (`Category not found`, or `Validation error` for `0`); no product row written or changed, no activity row. Categories are hard-deleted, so a deleted category is the same unknown id |
| PROD-N17 | Negative | Duplicate category name (#418) | `POST /categories` with an existing name, or `PUT /categories/:id` renaming to another category's name | `409 Category already exists` (not `500`); no row created or renamed; no activity row (API Vitest `categories.test.ts`) |
| PROD-N18 | Negative | Delete a category that products use (#418) | `DELETE /categories/:id` while a product has that `categoryId` | `409 Category is in use` (not `500`); category and product unchanged; no `DELETE` activity row; an unused category still deletes with `200` (API Vitest `categories.test.ts`) |
| PROD-N19 | Negative | Product option create guards (#417, extends PROD-N02) | `POST /products/:product_id/options` for an unknown or soft-deleted product, and with `additionalPrice` `-1` / `-5000` / `1.5` | Unknown or trashed product: `404 Product not found` (not `500`/`201`); negative or non-integer price: `400 Validation error`; no `product_options` row, no activity row, so no order total can drop below 0. Valid body on a live product (price `0` or omitted included) is `201` with one `CREATE` / `PRODUCT` activity row (entity id = product id, `details.optionId`) (API Vitest `products.test.ts`) |
| PROD-N20 | Negative | `PATCH` a soft-deleted product (#416) | `PATCH /products/:id` on a trashed product, with and without `stock` | `404 Product not found`; the write and the `stock_history` insert both filter `deleted_at IS NULL`, so row, stock, `stock_history` and `activity_logs` are unchanged (API Vitest `products.test.ts`, `stock-history.test.ts`) |
| PROD-N21 | Negative | Restore a product that is not deleted (#416) | `POST /products/trash/:id/restore` on a live or unknown product | `404 Product not found` (update filters `deleted_at IS NOT NULL`); row unchanged, no activity row (API Vitest `products.test.ts`) |
| PROD-N22 | Negative | Unknown category id and category writes without permission (#423) | `GET`/`PUT`/`DELETE /categories/99999`; `POST`/`PUT`/`DELETE /categories` as `cashier` and with no session | Unknown id: `404 Category not found`; `cashier` `403`, anonymous `401`; category unchanged, no `UPDATE`/`DELETE` activity row (API Vitest `categories.test.ts`) |
| PROD-N23 | Negative | Duplicate barcode or SKU (#526) | `POST /products` or `PATCH /products/:id` with a `barcode`/`sku` another product (trashed included) already has | `409 Barcode already exists` / `409 SKU already exists` (not `500`); nothing written, no activity row; a product may re-send its own code |
| PROD-N24 | Negative | Invalid barcode/sku and list query (#526) | `barcode`/`sku` of 65 chars or a non-string; `GET /products` with `page=0`, `-1`, `abc`, `1.5`, `limit=0`, `101`, `abc`, empty `barcode` | `400 Validation error`; nothing stored; 64 chars and `limit=100` are accepted |

## Stock / Inventory (Atomic Oversell Prevention)

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| STK-P01 | Positive | Stock decrements on completed order | Checkout 2 units of product with stock `10` | Order succeeds; product stock atomically becomes `8` |
| STK-P02 | Positive | Stock history Type badge | Open `/id/product/:id` for a product with a checkout row (`reason` = `Order ORD-...`, negative change) and a manual positive-change row (created by `PATCH /products/:id` with a higher `stock`; `reason` = `Manual adjustment`, one row per changed stock edit, none when `stock` is absent or unchanged) | `Tipe` column shows `Penjualan` for the checkout row and `Restock` for the positive manual row. Type is derived in `toStockHistory` (`stock_history` has no type column; no migration) |
| STK-N01 | Negative | Out-of-stock product in POS UI | Click product with stock `0` (e.g. `Roti Bakar`) | Card is `cursor-not-allowed`; item is not added to cart |
| STK-N02 | Negative | Concurrent checkout exceeds stock | Two concurrent `POST /orders` requests each requesting `2` units when stock is `2` | Exactly one request succeeds; the second fails with `409 Conflict` / `Insufficient stock` (no negative stock). Failed order leaves no `orders`/`order_items`/`stock_history` rows and no stock change (DB trigger aborts the D1 batch when an update lowers `stock` below `0`; restock/cancel on legacy negative rows still passes); verified by Vitest with 6 parallel requests |
| STK-N03 | Negative | Stock history row with unknown reason | Row with empty or unrecognised `reason` and a zero/negative change | `Tipe` badge shows `Koreksi` (derived fallback); an unmapped type value would render the neutral `Lainnya`. Never an empty badge |
| STK-P03 | Positive | Stock history pager shown only with more than one page (#229) | Open `/id/product/:id` for a product with 11 history rows (page size 10) | `Halaman 1 dari 2`, `Selanjutnya` visible; click it shows `Halaman 2 dari 2` |
| STK-N04 | Negative | Stock history with a single page (#229) | Open `/id/product/:id` for a product with 3 history rows | No `Halaman X dari Y`, `Sebelumnya` or `Selanjutnya` on screen (same rule for every list using `NewPagination` and the activity log) |
| STK-P04 | Positive | Stock history refreshes after editing stock (#264) | On `/id/product/:id` click `Edit Produk`, change `Stok` from `10` to `15`, save | Drawer closes and the table shows a new top row `Stok Masuk` `+5` `10` `15` `Manual adjustment` without reloading; the update mutation invalidates `["products","stock-history",id]` (E2E `editing stock adds the new history row without reload`) |
| STK-N05 | Negative | Edit without a stock change adds no history row (#264) | On `/id/product/:id` change only the name, save | `PATCH` is sent; no `Manual adjustment` row appears in the table (E2E `editing without a stock change adds no history row`) |

## Discard Changes Guard on Form Drawers/Dialogs (#220)

Shared `useDiscardGuard` (`web/src/components/common/DiscardGuard.tsx`), used by `FormSheet` (product, category, promotion, customer, user), the open/close shift dialogs, and the refund and cancellation dialogs. E2E: `web/tests/e2e/discard-changes.spec.ts` (DISC-P01 to P07 and N02 on `FormSheet` forms).

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| DISC-P01 | Positive | Dirty form + outside click asks first | Open a form drawer, type in the first field, click the dimmed area outside the drawer | Alert `Buang perubahan?` with `Lanjut mengedit` and `Buang`; drawer stays open behind it |
| DISC-P02 | Positive | Keep editing | From DISC-P01 click `Lanjut mengedit` | Alert closes, drawer stays open, typed value is kept |
| DISC-P03 | Positive | Discard | From DISC-P01 click `Buang` | Alert and drawer both close; nothing is saved (no `POST`/`PUT`/`PATCH`) |
| DISC-P04 | Positive | Clean form closes at once | Open a form drawer, change nothing, click outside | Drawer closes with no alert |
| DISC-P05 | Positive | Cancel closes without asking | Type in a field, click `Batal` | Drawer closes with no alert (the user already chose to leave) |
| DISC-P06 | Positive | Dirty + Esc asks first | Type in a field, press `Escape` | Same alert as DISC-P01; drawer stays open |
| DISC-P07 | Positive | Edit form pre-filled is clean | Open an existing product/category/customer/user for edit, change nothing, click outside | Drawer closes with no alert (pre-fill is not a change) |
| DISC-N01 | Negative | Keep editing never discards | From DISC-P01 click `Lanjut mengedit`, then press `Simpan` after a valid edit | Form submits normally with the typed values; no data loss |
| DISC-N02 | Negative | Alert is not a second way to lose data by accident | Dirty form, press `Escape` twice | First `Escape` opens the alert, second closes only the alert (`Lanjut mengedit`); drawer stays open |

## Cancellation Reasons CRUD (#224)

API: `api/test/cancellation-reasons.test.ts`. Web: `web/tests/e2e/cancellation-reasons.spec.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| CANR-P01 | Positive | Admin creates a reason | `POST /cancellation-reasons` `{ reason: "  Salah pesan  " }` | `201`; name stored trimmed; `is_active` true; `CREATE` / `CANCELLATION_REASON` activity row |
| CANR-P02 | Positive | Cancel dialog lists active only | `GET /cancellation-reasons` as `cashier` after one reason is deactivated | Only active rows; same `{ success, data: [...] }` shape as before |
| CANR-P03 | Positive | Admin lists inactive too | `GET /cancellation-reasons?all=1` as `admin` | Active and inactive rows |
| CANR-P04 | Positive | Update and toggle | `PUT /:id` with a new name / `isActive: false`, then `true` | `200`; `UPDATE` activity row; omitted `isActive` keeps the old value; a reason keeping its own name is not a duplicate |
| CANR-P05 | Positive | Delete unused reason | `DELETE /:id` on a reason no order uses | Row removed; body `{ id, mode: "hard" }`; `DELETE` activity row with `mode` |
| CANR-P06 | Positive | Delete used reason | `DELETE /:id` on a reason set on an order (`orders.cancellation_reason_id`) | Row stays with `is_active = false`; order keeps its reason; body `mode: "soft"`; toast says it was deactivated |
| CANR-P07 | Positive | Settings UI CRUD | As `admin` in `Pengaturan` > `Alasan Pembatalan`: add, edit, toggle the switch, delete via confirm dialog | Requests `POST` / `PUT` / `PUT` / `DELETE`; table refreshes after each; inactive rows stay listed with the switch off |
| CANR-N01 | Negative | RBAC | `manager` / `cashier` call `POST`, `PUT`, `DELETE` or `GET ?all=1`; no session | `403` (`401` without session); manager UI shows only active rows, no add / edit / switch / delete controls |
| CANR-N02 | Negative | Invalid name | `reason` empty, blank, missing, not a string, 101 chars | `400 Validation error`; 100 chars is accepted; the form input is capped at 100 and blank disables Simpan |
| CANR-N03 | Negative | Duplicate name | `POST` or `PUT` a name equal to another one ignoring case and surrounding spaces | `409 Cancellation reason already exists`; nothing written; the drawer stays open with the error toast |
| CANR-N04 | Negative | Unknown id | `PUT` / `DELETE /99999` | `404` |
| CANR-N05 | Negative | Delete never breaks history | `DELETE` a reason used by an order | Order row and `/reports/cancellations` keep their reason; never a foreign-key error |
| CANR-N06 | Negative | Cancel delete | Click the row's `Hapus`, then `Batal` in the confirm dialog | No `DELETE` request |

## Uploaded Assets

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| ASSET-P01 | Positive | Uploaded logo loads through the web origin | `POST /settings/branding/logo` as `admin`, then `GET` the returned `logoUrl` (`/api/v1/assets/branding/logo-<uuid>`); legacy `/assets/...` path still served by the API | `200` with image `content-type`, `nosniff`, `default-src 'none'` CSP and long `cache-control` |
| ASSET-N01 | Negative | Unknown asset key | `GET /api/v1/assets/branding/nope` | `404`, no body leak |
| ASSET-N02 | Negative | Backups are never served as assets | `GET /api/v1/assets/backups/daily/<date>.sql.gz.enc` and `GET /assets/backups/...` unauthenticated, even when the object exists in R2 | `404` on both routes, no body leak and no `max-age` cache header |
| ASSET-P02 | Positive | Every public prefix is served | `GET` `/api/v1/assets/products/<id>-<uuid>` and `/assets/branding/logo-<uuid>` (and `/assets/...` legacy path) | `200` on both routes |
| ASSET-N03 | Negative | Deny by default | `GET /api/v1/assets/exports/x`, `/assets/random/x` and `/assets/x` unauthenticated, even when the object exists in R2 | `404` on both routes, no `max-age` cache header |
| ASSET-N04 | Negative | New upload prefix forces a decision | Add `uploadAsset(` with key prefix not in `PUBLIC_ASSET_PREFIXES` (`api/src/routes/misc.ts`) | `api/test/assets.test.ts` fails until the prefix is allowlisted or the upload is moved elsewhere |
