# Release notes flow

GitHub Releases is the changelog (no `CHANGELOG.md`).

1. PR title uses an English Conventional Commits prefix (enforced by `pr-title.yml`).
2. `label-pr.yml` sets one `type:<prefix>` label from the title (on open/edit/push). Changing the title replaces the label.
3. On tag `v*`, `release.yml` generates notes; `.github/release.yml` groups PRs by label.
4. Add a **Highlights** section by hand when editing the release.

| Prefix | Label | Release group |
|---|---|---|
| `feat` | `type:feat` | Features |
| `fix` | `type:fix` | Fixes |
| `perf` | `type:perf` | Performance |
| `docs`, `ci` | `type:docs`, `type:ci` | Docs and CI |
| `chore`, `refactor`, `test` | `type:chore`, `type:refactor`, `type:test` | Chores |
| `build`, `style`, `revert`, unlabeled | `type:build`, `type:style`, `type:revert` | Other |

Preview: `gh api repos/agpprastyo/POS-kasir/releases/generate-notes -f tag_name=vX.Y.Z -f target_commitish=master`.
