# PNTC: Promotions API

Covers `GET/POST/PUT/DELETE /promotions` on the Worker (#101 stage 1). Web edit form and active toggle are not built yet; see the remaining list in the PR. Automated in `api/test/promotions.test.ts`.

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
