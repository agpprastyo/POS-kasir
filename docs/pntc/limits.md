# PNTC: Per-workspace limits (#627)

Numeric limits `products` and `users` from the optional `workspaceFeatures` resolver (`docs/embedding.md`). Denial is `403` with `details.code: "limit_reached"` and `details.limit`, never `401`. Tests: `api/test/limits.test.ts` (resolver injected through `createApp({ workspaceFeatures })`).

Only creation is gated: `POST /products` counts active (not trashed) products of the workspace; `POST /users` (which adds the workspace member) counts active users that are members of the workspace. The count and the insert run in one SQL statement, so two concurrent creates cannot both pass. There is no separate member-add route.

| ID | Type | Scenario | Input / Steps | Expected Result |
| --- | --- | --- | --- | --- |
| LIM-P01 | Positive | Unlimited by default | `POST /products` and `POST /users` with no resolver, and with a resolver that sets no limit | `201` each |
| LIM-P02 | Positive | Update and delete stay allowed, trashed products do not count, limit change is live | At the products limit: `PATCH` and `DELETE /products/:id` are `200`; the trashed product frees one slot; raise the limit and create again | `200` for update and delete; the next create is `201`, then `403` at the new limit; the change applies on the very next request |
| LIM-P03 | Positive | Deactivated users do not count, update stays allowed | At the users limit: `PUT /users/:id` is `200`; `DELETE /users/:id` (deactivates); create again; raise the limit | Update `200`; create `201` after the deactivation, `403` at the limit; the change applies on the very next request |
| LIM-P04 | Positive | Limits are per workspace | Workspace `default` has limit `0`, workspace B has limit "current + 1"; create a product and a user in B with `X-Workspace-Id` | First create in B is `201` for both, the second is `403`; one `workspace_members` row added in B |
| LIM-N01 | Negative | Product create at the limit | Limit `current + 2`; create 3 products | Two `201`, third `403 limit_reached` (`limit: "products"`), no row added |
| LIM-N02 | Negative | Limit `0` denies all product creates | Limit `products: 0`; `POST /products` | `403 limit_reached`, even with no products |
| LIM-N03 | Negative | User create at the limit | Limit `current + 2`; create 3 users | Two `201`, third `403 limit_reached` (`limit: "users"`), no `user`, `account` or `workspace_members` row added |
| LIM-N04 | Negative | Limit `0` denies all user creates | Limit `users: 0`; `POST /users` | `403 limit_reached` |
| LIM-N05 | Negative | Concurrent creates at the edge | One slot left; 3 parallel `POST /products`, and 3 parallel `POST /users` | Exactly one `201`, the others `403 limit_reached` |
| LIM-N06 | Negative | Never gated | Limits `0`; `GET /orders`, `GET /shifts/current`, `POST /shifts/start` | None answers `limit_reached` or `403` |
