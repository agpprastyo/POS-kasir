## Code Review

### Blocker
<!-- Critical issues that must be fixed before merging (bugs, security, breaking changes, failing tests) -->
- None

### Major
<!-- Significant issues related to architecture, performance, or maintainability -->
- None

### Minor
<!-- Small improvement suggestions, naming, formatting, or nitpicks -->
- None

### Endpoint Checks (mutation/upload)
<!-- Mandatory for PRs touching mutation/upload endpoints -->
- [ ] `401` returned for unauthenticated requests
- [ ] `404` returned for non-existent resource IDs (see #362)
- [ ] `Idempotency-Key` replay with mismatched payload rejected (`requestHash` mismatch, see #366)

### Data in shared storage
<!-- Mandatory for PRs that write or export data to R2/storage (see #375) -->
- [ ] No existing public route (e.g. `/assets/*`, `/api/v1/assets/*` in `api/src/routes/misc.ts`) can serve the new keys
- [ ] Test proves `404`/`401` for the new keys via the old public route
- [ ] Data encrypted at rest
- [ ] Who can read it and retention period documented

### Landing
<!-- Mandatory for PRs with user-facing changes -->
- [ ] `landing/src/i18n.ts` (en + id) updated, or `Landing: n/a` with reason stated in the PR
- [ ] Landing claims match the app (no feature claimed that does not exist)

### Web UI & Mobile UX
<!-- Mandatory for PRs touching web/src or landing/src (see docs/design-system.md) -->
- [ ] `design/check.sh` and `design/check-ui-slop.sh` pass; no baseline was raised
- [ ] Swiss-Industrial discipline kept: no blobs/gradients/backdrop-blur, no raw Tailwind colors, no accent spam or `< 24px` `text-brand`, solid `ring-ring`, calm copy without `!`
- [ ] Mobile `375×812` UX verified: no clipped horizontal tables, CRUD chrome `<= 280px`, `>= 44px` touch targets, Bottom `Drawer` for mobile pickers/sheets, `inputMode` on numeric inputs
- [ ] Dark mode & i18n (`id` + `en`) verified without hardcoded English strings or broken SVG contrast

### Verdict
- [ ] **Approve** — Ready to merge
- [ ] **Request Changes** — Requires fixes for the Blocker/Major items above
- [ ] **Comment** — Notes/discussion without blocking merge
