#!/bin/sh
# Prints the PENDING D1 migrations that carry a `ci:allow-destructive` marker (#611).
# Read only: runs `wrangler d1 migrations list` and greps files in api/drizzle/. Exit 0 whether
# or not anything matches; non-zero only when the wrangler call itself fails.
# Usage: scripts/pending-destructive-migrations.sh <db-name> <env>   (run from api/)
#        scripts/pending-destructive-migrations.sh --self-test       (no wrangler call)
# Env: DRIZZLE_DIR (default <repo>/api/drizzle), PENDING_OVERRIDE (use this text instead of wrangler).
# ponytail: pending names are scraped from the wrangler table by `*.sql` pattern; revisit if
# wrangler adds a --json mode for `migrations list`.
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

if [ "$1" = "--self-test" ]; then
	t=$(mktemp -d) || exit 2
	trap 'rm -rf "$t"' EXIT
	printf '%s\n' '-- ci:allow-destructive drops legacy column' 'ALTER TABLE a DROP COLUMN b;' >"$t/0001_drop.sql"
	printf '%s\n' 'CREATE TABLE c (id integer);' >"$t/0002_safe.sql"
	printf '%s\n' '-- ci:allow-destructive old' 'DROP TABLE x;' >"$t/0000_applied.sql"
	run() { DRIZZLE_DIR=$t PENDING_OVERRIDE=$1 sh "$self" db env; }
	table='Migrations to be applied:
│ 0001_drop.sql │
│ 0002_safe.sql │'
	[ "$(run "$table")" = "0001_drop.sql" ] || { echo "self-test: pending destructive not reported" >&2; exit 1; }
	[ -z "$(run '│ 0002_safe.sql │')" ] || { echo "self-test: safe pending reported" >&2; exit 1; }
	[ -z "$(run '✅ No migrations to apply!')" ] || { echo "self-test: empty pending reported" >&2; exit 1; }
	[ -z "$(run '│ 9999_gone.sql │')" ] || { echo "self-test: unknown file reported" >&2; exit 1; }
	echo "self-test ok"
	exit 0
fi

[ $# -eq 2 ] || { echo "usage: $0 <db-name> <env> | --self-test" >&2; exit 2; }
dir=${DRIZZLE_DIR:-$(dirname "$self")/../api/drizzle}
if [ -n "${PENDING_OVERRIDE+x}" ]; then
	pending=$PENDING_OVERRIDE
else
	pending=$(npx wrangler d1 migrations list "$1" --env "$2" --remote) || {
		echo "wrangler d1 migrations list failed" >&2
		exit 1
	}
fi
printf '%s\n' "$pending" | grep -oE '[A-Za-z0-9_.-]+\.sql' | sort -u | while read -r name; do
	[ -f "$dir/$name" ] && grep -qi 'ci:allow-destructive' "$dir/$name" && echo "$name"
done
exit 0
