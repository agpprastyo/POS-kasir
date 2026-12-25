# PNTC: Customers API

Covers `POST /customers`, `PUT /customers/:id`, `DELETE /customers/:id` (#646) (`customers.phone` is UNIQUE, #419) and `GET /customers?q=&limit=` search (#572). Automated in `api/test/customers.test.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| CUST-P01 | Positive | Distinct phones; keep own phone | `POST /customers` with different phones; `PUT /customers/:id` with the customer's own phone | `201` each; `200` on the `PUT` |
| CUST-N01 | Negative | Duplicate phone on create | `POST /customers` with a phone already used | `409` `Phone already registered`; no row and no activity log added |
| CUST-N02 | Negative | Duplicate phone on edit | `PUT /customers/:id` with another customer's phone | `409` `Phone already registered`; customer unchanged |
| CUST-N03 | Negative | Edit unknown customer | `PUT /customers/<unknown id>` | `404` `Customer not found` |
| CUST-N04 | Negative | Get unknown customer (#423) | `GET /customers/<unknown id>` | `404` `Customer not found` |
| CUST-N05 | Negative | Customer writes without permission (#423) | `POST /customers` and `PUT /customers/:id` as `cashier`, and with no session | `403` for `cashier`, `401` anonymous; no row created or changed |
| CUST-P02 | Positive | Search by phone or partial name, limit respected (#572) | `GET /customers?q=087`; `GET /customers?q=ndi` (mixed case also); `GET /customers?q=087&limit=2`; `GET /customers/:id` for a match outside the page | `200`; only rows whose phone/name contain `q`, case-insensitive, ordered by name; at most `limit` rows; fetch by id still returns the customer |
| CUST-N06 | Negative | Short `q`, over-max `limit`, no match, wildcards (#572) | `GET /customers?q=a`; `GET /customers?limit=1000`; `GET /customers?q=zzzz`; `GET /customers?q=%25%25`; `GET /customers?limit=0`; `GET /customers` | 1-char `q`: `200` recent list (newest first, not filtered); `limit=1000` clamped to 100; no match: `200` empty list; `%`/`_` in `q` match literally, not as wildcards; `limit=0`: `400` `Validation error`; no params: every customer as before |
| CUST-P03 | Positive | Delete a customer without orders (#646) | `DELETE /customers/:id` with `customer.delete`, customer has no orders | `200`; the row is gone; one activity log row (`DELETE`, `CUSTOMER`, entity id only, no name/phone/email) |
| CUST-N07 | Negative | Delete without `customer.delete` (#646) | `DELETE /customers/:id` as `cashier`; same with no session | `403` for `cashier`, `401` anonymous; customer kept |
| CUST-N08 | Negative | Delete a customer of another workspace (#646) | `DELETE /customers/:id` with the id of a customer in a different workspace | `404` `Customer not found`; the other workspace's row kept |
| CUST-N09 | Negative | Delete unknown customer (#646) | `DELETE /customers/<unknown id>` | `404` `Customer not found` |
| CUST-N10 | Negative | Delete a customer that has orders (#646) | `DELETE /customers/:id` for a customer referenced by `orders.customer_id` | `409` `Customer has orders and cannot be deleted`; customer and orders unchanged; no activity log row |
| CUST-P04 | Positive | Delete dialog confirms and deletes (#662) | Customers page with `customer.delete`: row menu, `Hapus`, confirm in the dialog | `DELETE /customers/:id` sent once; toast "Pelanggan berhasil dihapus" (E2E `rbac.spec.ts`) |
| CUST-N11 | Negative | Delete a customer with orders from the UI (#662) | Confirm the dialog; API answers `409` | Toast "Pelanggan ini memiliki pesanan dan tidak dapat dihapus." (en: "This customer has orders and cannot be deleted."); list unchanged (E2E `rbac.spec.ts`) |
| CUST-N12 | Negative | `customer.delete` removed mid-session (#662) | Confirm the dialog; API answers `403` | Toast "Anda tidak memiliki izin untuk tindakan ini." (shared `forbidden` toast id, one toast); no generic "Gagal menghapus" text (E2E `rbac.spec.ts`) |
| CUST-N13 | Negative | Role without `customer.delete` (#662) | Open the row menu with `customer.read` + `customer.update` only | No `Hapus` item (E2E `rbac.spec.ts`) |

## Order page customer picker (#573)

Searchable combobox on `/order` over `GET /customers?q=&limit=` (#572). Automated in `web/src/lib/api/query/customers.test.ts` and `web/tests/e2e/customer-picker.spec.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| CPICK-P01 | Positive | Type to narrow, select attaches the customer (2,000 customers seeded) | Open `/order`, open the picker, type `087`, pick a row, pay | Page never requests the full list (only `limit=20`); typing sends `q=087`; the trigger shows the pick; `POST /orders` carries its `customerId` |
| CPICK-P02 | Positive | Selected customer outside the results stays shown | Pick a customer, reopen the picker and type a term that does not match them | Trigger still names the customer (fetched by id) |
| CPICK-P03 | Positive | Quick add from the empty state | Type a term with no match, press `Tambah pelanggan baru`, fill the name, save | Form opens; the new customer is selected on the cart; `POST /customers` sent once |
| CPICK-P04 | Positive | Offline search filters the cached recent set | Open the picker online (recent N cached), go offline, type part of a cached name | Matching cached customers listed, no error page |
| CPICK-N01 | Negative | No match shows the empty state | Type `zzzz` | `Pelanggan tidak ditemukan.` and the `Tambah pelanggan baru` row (hidden without `POST /customers` access) |
| CPICK-N02 | Negative | q shorter than 2 chars | Type `a` | No `q` sent; recent list shown, not filtered |
| CPICK-N03 | Negative | Offline cache stays small | Search online with a term, then look at the device cache | Only the recent `limit` customers (`customers-recent`) and the selected one (`customer-selected`) are stored; search results are not, and the management page's full-list entry (`customers`) is neither read nor overwritten |
| CPICK-N04 | Negative | Server answer is not masked offline | `GET /customers` answers `500` while a cached set exists | Error surfaces; cached rows are not served |
