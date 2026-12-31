#!/bin/sh
# Ratchet guardrail: every new helper in api/src/lib/*.ts must have a matching
# unit test file in api/test/<name>.test.ts.
# Baseline file may only shrink.

set -eu

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root" || exit 2

baseline="${1:-api/lib-test-baseline.txt}"
[ -f "$baseline" ] || { echo "missing baseline: $baseline" >&2; exit 2; }

tmp=$(mktemp -d) || exit 2
trap 'rm -rf "$tmp"' EXIT

: >"$tmp/current"
for f in api/src/lib/*.ts; do
	[ -f "$f" ] || continue
	base=$(basename "$f" .ts)
	if [ ! -f "api/test/${base}.test.ts" ]; then
		echo "$f" >>"$tmp/current"
	fi
done
sort -o "$tmp/current" "$tmp/current"

grep -vE '^(#|[[:space:]]*$)' "$baseline" | sort >"$tmp/base" || : >"$tmp/base"

new_missing=$(comm -13 "$tmp/base" "$tmp/current")
stale=$(comm -23 "$tmp/base" "$tmp/current")

fail=0
if [ -n "$new_missing" ]; then
	echo "::error::New api/src/lib/*.ts file(s) missing unit tests:" >&2
	echo "$new_missing" >&2
	fail=1
fi
if [ -n "$stale" ]; then
	echo "::error::Stale entries in $baseline (test now exists — remove them):" >&2
	echo "$stale" >&2
	fail=1
fi

if [ "$fail" -ne 0 ]; then
	exit 1
fi

count=$(wc -l <"$tmp/current" | tr -d ' ')
echo "api-lib-test guardrail ok ($count baselined, 0 new missing)"
