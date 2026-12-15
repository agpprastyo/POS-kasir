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

### Verdict
- [ ] **Approve** — Ready to merge
- [ ] **Request Changes** — Requires fixes for the Blocker/Major items above
- [ ] **Comment** — Notes/discussion without blocking merge
