#!/bin/sh
# Fails on destructive Drizzle migrations and edits to already-applied migrations (#397).
# Schema drift (schema.ts without a generated migration) is gated separately in
# ci-api.yml via `drizzle-kit generate` + git status.
#
# Escape hatch for a deliberate, reviewed destructive migration: put a
#   -- ci:allow-destructive <reason>
# comment anywhere in the SQL file. DROP TRIGGER/INDEX/VIEW are not flagged:
# they are recreate patterns with no data loss (see 0002_*.sql).
#
# Table rebuilds (PRAGMA foreign_keys / DROP TABLE + RENAME) break on D1 remote, where
# foreign_keys is always ON and cannot be turned off in a migration (#376 0007_rbac, #394).
# A migration that does this needs a
#   -- ci:fk-safe <reason>
# comment explaining why it is safe with FKs enforced (the reason is mandatory).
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

# 3) Table rebuilds need a reasoned -- ci:fk-safe marker.
for f in api/drizzle/*.sql; do
	[ -e "$f" ] || continue
	body=$(sed 's/^[[:space:]]*--.*$//' "$f")
	hit=""
	echo "$body" | grep -qiE 'pragma[[:space:]]+(defer_)?foreign_keys' && hit="PRAGMA foreign_keys"
	if echo "$body" | grep -qiE 'drop[[:space:]]+table' \
		&& echo "$body" | grep -qiE 'rename[[:space:]]+(to|table)|alter[[:space:]]+table[^;]*rename[[:space:]]'; then
		hit="${hit:+$hit, }DROP TABLE + RENAME"
	fi
	[ -n "$hit" ] || continue
	if grep -qE -e '--[[:space:]]*ci:fk-safe[[:space:]]+[^[:space:]]' "$f"; then
		echo "ci:fk-safe marker in $f ($hit); FK safety reviewed?"
	else
		echo "table rebuild ($hit) in $f; add '-- ci:fk-safe <reason>' only if safe with foreign_keys ON" >&2
		fail=1
	fi
done

[ "$fail" -eq 0 ] && echo "drizzle migrations clean"
exit "$fail"
