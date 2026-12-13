#!/bin/sh
# Fails on destructive Drizzle migrations and edits to already-applied migrations (#397).
# Schema drift (schema.ts without a generated migration) is gated separately in
# ci-api.yml via `drizzle-kit generate` + git status.
#
# Escape hatch for a deliberate, reviewed destructive migration: put a
#   -- ci:allow-destructive <reason>
# comment anywhere in the SQL file. DROP TRIGGER/INDEX/VIEW are not flagged:
# they are recreate patterns with no data loss (see 0002_*.sql).
# ponytail: DELETE...WHERE spanning multiple lines false-positives; use the marker.
cd "$(dirname "$0")/.." || exit 1
fail=0

# 1) Edits to applied migrations, when a base commit is given ($1).
if [ -n "${1:-}" ] && git cat-file -e "$1" 2>/dev/null; then
	modified=$(git diff --name-only --diff-filter=M "$1" HEAD -- 'api/drizzle/*.sql' 'api/drizzle/meta/*_snapshot.json')
	if [ -n "$modified" ]; then
		echo "applied migration edited; add a new migration instead:" >&2
		echo "$modified" >&2
		fail=1
	fi
fi

# 2) Destructive statements in any migration SQL.
for f in api/drizzle/*.sql; do
	[ -e "$f" ] || continue
	if grep -qi 'ci:allow-destructive' "$f"; then
		echo "ci:allow-destructive marker in $f; data loss reviewed?"
		continue
	fi
	# Full-line comments stripped; statement-breakpoint suffixes are harmless.
	if sed 's/^[[:space:]]*--.*$//' "$f" | grep -inE \
		-e 'drop[[:space:]]+table' \
		-e 'drop[[:space:]]+column' \
		-e 'alter[[:space:]]+table[^;]*[[:space:]]drop[[:space:]]' \
		-e 'truncate([[:space:]]+table)?[[:space:]]' \
		-e 'delete[[:space:]]+from' \
	| grep -ivE 'delete[[:space:]]+from[^;]*where[[:space:]]'; then
		echo "destructive statement in $f; add '-- ci:allow-destructive <reason>' only if intentional" >&2
		fail=1
	fi
done

[ "$fail" -eq 0 ] && echo "drizzle migrations clean"
exit "$fail"
