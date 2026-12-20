# PNTC: Customers API

Covers `POST /customers` and `PUT /customers/:id` (`customers.phone` is UNIQUE, #419). Automated in `api/test/customers.test.ts`.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| CUST-P01 | Positive | Distinct phones; keep own phone | `POST /customers` with different phones; `PUT /customers/:id` with the customer's own phone | `201` each; `200` on the `PUT` |
| CUST-N01 | Negative | Duplicate phone on create | `POST /customers` with a phone already used | `409` `Phone already registered`; no row and no activity log added |
| CUST-N02 | Negative | Duplicate phone on edit | `PUT /customers/:id` with another customer's phone | `409` `Phone already registered`; customer unchanged |
| CUST-N03 | Negative | Edit unknown customer | `PUT /customers/<unknown id>` | `404` `Customer not found` |
| CUST-N04 | Negative | Get unknown customer (#423) | `GET /customers/<unknown id>` | `404` `Customer not found` |
| CUST-N05 | Negative | Customer writes without permission (#423) | `POST /customers` and `PUT /customers/:id` as `cashier`, and with no session | `403` for `cashier`, `401` anonymous; no row created or changed |
