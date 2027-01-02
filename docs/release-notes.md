# Release notes flow

GitHub Releases is the changelog (no `CHANGELOG.md`).

1. PR title uses an English Conventional Commits prefix (enforced by `pr-title.yml`).
2. `label-pr.yml` sets one `type:<prefix>` label from the title (on open/edit/push). Changing the title replaces the label.
3. On tag `v*`, `release.yml` generates notes; `.github/release.yml` groups PRs by label.
4. Add a **Highlights** section by hand when editing the release.
5. Add an **Upgrade notes** section by hand to every release (self-hosters read it before upgrading, see `docs/self-host.md`). Template:

```md
## Upgrade notes
- D1 migration: yes (`NNNN_name.sql`) / no
- New secrets or variables: none / `NAME` (where to set it)
- Breaking changes: none / description
```

Pending for the next release (move into its Upgrade notes when tagging):
- D1 migration: yes (`0006_orders_client_fields.sql`): nullable `orders.client_created_at`, `orders.client_order_id` and a partial UNIQUE index on `client_order_id`. Additive, no data rewrite; apply before deploying the new API.

## Custom RBAC (#129): notes for the v0.9.0 release

Custom RBAC shipped in stages: schema and API in `0007_rbac` (v0.6.1), web menus, `GET /api/v1/me` and the `/roles` page in v0.8.0, and the legacy column drop `0014_drop_user_role` in v0.8.0. This section is the consolidated text for the v0.9.0 release page. Test scenarios: Linear PNTC docs (LokaKas CE).

```md
## Highlights
- Custom roles: a super admin builds roles from a fixed permission list (`product.write`, `report.view`, `user.manage`, `role.manage`, ...) on the `/roles` page and gives each user one role.
- Menus, buttons and routes follow permissions, not role names. A page without the needed permission opens `/forbidden` and keeps the session.
- `GET /api/v1/me` returns the signed-in user's role and permissions; `GET /api/v1/roles` is readable with `user.manage` so the user form can list roles.

## Upgrade notes
- D1 migrations: `0007_rbac.sql` (roles table, `user.role_id`; existing `admin` users become `super_admin`, `manager` and `cashier` keep equivalent permissions) and `0014_drop_user_role.sql` (drops the legacy `user.role` column; irreversible, recover with a D1 backup or Time Travel).
- Bootstrap: the first sign-up on an empty `user` table becomes `super_admin`; after that `POST /api/auth/sign-up/email` answers `403 Registration is closed` and users are created by a super admin (or a role with `user.manage`).
- Super admin cannot be demoted, deactivated or deleted through the API or the web, not even by another super admin. Grant or revoke it with the script, in `api/`:
  `npm run create-admin -- --email <email> --promote --remote --env production` (sets the role to `super_admin`)
  `npm run create-admin -- --email <email> --demote --remote --env production` (sets the role to `cashier`)
  Without `--promote`/`--demote` and with `--password`, the script creates a new super admin. Keep at least one super admin.
- API responses still carry `user.role` (role name from the membership), so existing clients keep working. New secrets: none.
- Breaking changes: none for clients. Custom code that read the `user.role` column from D1 must read `user.role_id` joined to `roles.name`.
```

| Prefix | Label | Release group |
|---|---|---|
| `feat` | `type:feat` | Features |
| `fix` | `type:fix` | Fixes |
| `perf` | `type:perf` | Performance |
| `docs`, `ci` | `type:docs`, `type:ci` | Docs and CI |
| `chore`, `refactor`, `test` | `type:chore`, `type:refactor`, `type:test` | Chores |
| `build`, `style`, `revert`, unlabeled | `type:build`, `type:style`, `type:revert` | Other |

Preview: `gh api repos/agpprastyo/lokakas/releases/generate-notes -f tag_name=vX.Y.Z -f target_commitish=master`.
