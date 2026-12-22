# PNTC: Customers API

Covers `POST /customers`, `PUT /customers/:id` (`customers.phone` is UNIQUE, #419) and `GET /customers?q=&limit=` search (#572). Automated in `api/test/customers.test.ts`.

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
