# PNTC: Promotions

Covers `GET/POST/PUT/DELETE /promotions` on the Worker (#101 stage 1, `api/test/promotions.test.ts`) and the web page `/promotions` (#101 stage 2, `web/tests/e2e/promotions.spec.ts`, `web/src/lib/api/adapters.test.ts`). Rows `PRM-P01` to `PRM-N05` are API; rows `PRM-W*` are web.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| PRM-P01 | Positive | Edit promotion | `manager`/`admin`: `PUT /promotions/:id` with `{name, discountValue, maxDiscountAmount, minOrderAmount}` | `200`; response and `GET /promotions` show the new values (`maxDiscountAmount`, `minOrderAmount` stored and returned); one `UPDATE` / `PROMOTION` activity row with the changed field names |
| PRM-P02 | Positive | Active toggle | `PUT /promotions/:id` with `{isActive: false}` then `{isActive: true}` | `200` each time; other fields unchanged; `{maxDiscountAmount: null}` clears the cap |
| PRM-P03 | Positive | Percentage boundary | `POST` with `percentage` value `100`; `fixed` value above `100` (e.g. `5000`) | `201`; the cap applies to `percentage` only |
| PRM-N01 | Negative | Unknown or deleted id | `PUT /promotions/:id` with an unknown or soft-deleted id | `404 Promotion not found`, no change |
| PRM-N02 | Negative | DELETE unknown id | `DELETE /promotions/:id` with an unknown or already deleted id | `404`; no `DELETE` activity row is written (a real delete writes exactly one) |
| PRM-N03 | Negative | Percentage above 100 | `POST` with `percentage` value `101`; `PUT` with `discountValue: 101` on a `percentage` promo; `PUT {discountType: "percentage"}` on a `fixed` promo holding `5000` | `400 Validation error` with `details.fieldErrors.discountValue`; nothing stored |
| PRM-N04 | Negative | Invalid edit body | `PUT` with `{}`, value `0`, `-5`, `1.5`, empty name, unknown `discountType`, negative `minOrderAmount`, non-boolean `isActive`, unknown key, malformed JSON | `400 Validation error` |
| PRM-N05 | Negative | `cashier` mutates | `cashier` calls `PUT` or `DELETE /promotions/:id` | `403 Forbidden`; promotion unchanged. Unauthenticated `PUT` returns `401` |
| PRM-WP01 | Positive | Edit from table | `manager`/`admin`: row menu, `Ubah`; change only the discount value; `Simpan Promosi` | Drawer is pre-filled (name, value, cap, minimum); one `PUT /promotions/:id` with only `{discountValue}`; one success toast; row shows the new value |
| PRM-WP02 | Positive | Clear the cap | Edit a percentage promo, set `Maksimal Potongan` to `0` | `PUT` body `{maxDiscountAmount: null}`; the `Maks:` line disappears |
| PRM-WP03 | Positive | Active toggle | Click the row switch (`Aktifkan promosi <nama>`) | One `PUT` with `{isActive}`; switch is disabled while the request runs; one toast; badge follows the new state |
| PRM-WP04 | Positive | Create with cap and minimum | `percentage` 20, `Maksimal Potongan` 15000, `Minimal Pesanan` 50000; then `fixed` 5000 | Body has `maxDiscountAmount` and `minOrderAmount` for percentage; `fixed` hides the cap field and never sends it; `0` cap is omitted |
| PRM-WP05 | Positive | Table columns | Open `/promotions` | Columns are Nama Promosi, Diskon, Status, Aksi: no scope (`ORDER`) and no Periode column; no Sampah tab |
| PRM-WN01 | Negative | Percentage above 100 | Type `percentage` with value `101` | Inline error `Diskon persentase maksimal 100`; `Simpan Promosi` disabled; no request. `100` is accepted; `fixed` above 100 is accepted |
| PRM-WN02 | Negative | Zero or negative values | Discount value `0` or `-5`; `Minimal Pesanan` `-1` | Inline error, `Simpan Promosi` disabled, no request |
| PRM-WN03 | Negative | Double click | Double click `Simpan Promosi` (create) or the row switch | Exactly one request and one success toast |
| PRM-WN04 | Negative | API `400` | API answers `400 {message}` on create or toggle | Server message shown once; drawer stays open (create); switch stays on the stored state; no success toast |
| PRM-WN05 | Negative | `cashier` | Sign in as `cashier`, open `/promotions` | Route is `manager+` only: redirected to forbidden (`PUT` rule is `admin` and `manager` only) |
