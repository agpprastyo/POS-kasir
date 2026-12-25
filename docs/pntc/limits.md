# PNTC: Per-workspace limits (#627, #635)

Numeric limits `products` and `users` from the optional `workspaceFeatures` resolver (`docs/embedding.md`). Denial is `403` with `details.code: "limit_reached"` and `details.limit`, never `401`. Tests: `api/test/limits.test.ts` (resolver injected through `createApp({ workspaceFeatures })`).

Only operations that raise the active count are gated: creation, product restore and user reactivation. `POST /products` counts active (not trashed) products of the workspace; `POST /users` (which adds the workspace member) counts active users that are members of the workspace. The count and the insert run in one SQL statement, so two concurrent creates cannot both pass. There is no separate member-add route.

`POST /products/trash/:id/restore` and `POST /users/:id/toggle-status` (inactive to active) use the same count in the same statement as the update, so concurrent restores or reactivations cannot both pass. Deactivation never counts against the limit. Fail open is unchanged: a resolver failure means no limit.

Reactivating a user who is already active (for example the loser of two parallel reactivations of the same user) answers the same `200` as the winner, never `limit_reached`; the limit is not exceeded. Restoring an unknown product id, or one that is not trashed, answers `404` even at a full limit.

`user.is_active` is global, the count is per workspace. A host can give one user memberships in several workspaces (`docs/embedding.md`: "Memberships of other workspaces are written by the host explicitly"; the session then picks the workspace with `X-Workspace-Id` or `active_workspace_id`). Reactivating such a user from workspace A would raise the active count of the other workspace without its limit check. When a `workspaceFeatures` resolver is set, `POST /users/:id/toggle-status` (inactive to active) of a user who is a member of another workspace answers `409` with `details.code: "member_of_other_workspace"`; without a resolver there are no limits and nothing changes. Known gap: the check runs before the update, so a membership added in between is not seen; a per-membership active flag would close it.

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
| LIM-N07 | Negative | Odd limit values through the create routes | `POST /products` and `POST /users` with limit `-1`, `count + 0.5` (twice), `Infinity`, `NaN` | `-1` is `403`; `count + 0.5` allows one create then `403`; `Infinity` and `NaN` are `201` (unlimited) |
| LIM-P05 | Positive | Restore and reactivate below the limit | One slot left; `POST /products/trash/:id/restore` and `POST /users/:id/toggle-status` on an inactive user; unknown ids | `200` each; unknown ids stay `404` |
| LIM-N08 | Negative | Product restore at the limit | Limit equals the active count, and limit `0`; `POST /products/trash/:id/restore` | `403 limit_reached` (`limit: "products"`), product stays trashed; with no limit it is `200` |
| LIM-N09 | Negative | User reactivation at the limit | Limit equals the active count, and limit `0`; toggle an inactive user | `403 limit_reached` (`limit: "users"`), user stays inactive; deactivating an active user stays `200`; with no limit reactivation is `200` |
| LIM-N10 | Negative | Concurrent restores and reactivations at the edge | One slot left; 3 parallel restores, and 3 parallel reactivations | Exactly one `200`, the others `403 limit_reached` |
| LIM-N11 | Negative | Parallel reactivations of the same user | One slot left; 3 parallel `POST /users/:id/toggle-status` on the same inactive user | All `200` (idempotent), no `limit_reached`; active count rose by exactly one |
| LIM-N12 | Negative | Restore of an unknown or active product at a full limit | Limit equals the active count; `POST /products/trash/:id/restore` with an unknown id, and with an active (not trashed) product id | `404` each, no `limit_reached` |
| LIM-N13 | Negative | Reactivate a user who is a member of another workspace | Resolver set; user inactive with memberships in `default` and `ws-b`; toggle from `default`; then the same without a resolver | `409` `member_of_other_workspace`, user stays inactive; without a resolver `200` |
