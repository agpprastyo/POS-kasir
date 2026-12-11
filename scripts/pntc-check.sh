#!/bin/sh
# PNTC ratchet (#248). Usage: scripts/pntc-check.sh [--list | --self-test]
# Every scenario ID in docs/pntc/*.md (table rows, not marked [manual]) must appear in a test
# file (api/test, web/tests, web/src, shared; *.test.* / *.spec.*), e.g. in a test name or a
# "// PNTC: ID" comment. IDs without a test live in pntc/unreferenced-baseline.txt, which may only
# shrink. Fails when an unreferenced ID is not in the baseline, or when the baseline lists an ID that
# is now referenced / manual / gone (remove it). Rules: docs/pntc/README.md.
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
ID='[A-Z]{2,6}-[PN][0-9]{2}'

if [ "$1" = "--self-test" ]; then
  t=$(mktemp -d) || exit 2
  trap 'rm -rf "$t"' EXIT
  mkdir -p "$t/docs/pntc" "$t/api/test" "$t/pntc"
  printf '%s\n' '| ID | Type |' '| FAKE-P01 | Positive | no test |' '| FAKE-P02 | Positive | printer [manual] |' \
    '| FAKE-P03 | Positive | has test |' 'prose mention FAKE-N09 is not a row' >"$t/docs/pntc/x.md"
  echo '// PNTC: FAKE-P03' >"$t/api/test/x.test.ts"
  run() { PNTC_ROOT=$t sh "$self" >/dev/null 2>&1; }
  : >"$t/pntc/unreferenced-baseline.txt"
  run && { echo "self-test: missing ID not rejected" >&2; exit 1; }
  echo FAKE-P01 >"$t/pntc/unreferenced-baseline.txt"
  run || { echo "self-test: baselined state rejected" >&2; exit 1; }
  echo '// PNTC: FAKE-P01' >>"$t/api/test/x.test.ts"
  run && { echo "self-test: stale baseline entry not rejected" >&2; exit 1; }
  : >"$t/pntc/unreferenced-baseline.txt"
  run || { echo "self-test: fully referenced state rejected" >&2; exit 1; }
  echo "self-test ok"
  exit 0
fi

cd "${PNTC_ROOT:-$(dirname "$0")/..}" || exit 2
tmp=$(mktemp -d) || exit 2
trap 'rm -rf "$tmp"' EXIT
base=pntc/unreferenced-baseline.txt
[ -f "$base" ] || { echo "missing $base" >&2; exit 2; }

grep -hE "^\| *$ID *\|" docs/pntc/*.md | grep -v '\[manual\]' | grep -oE "$ID" | sort -u >"$tmp/ids"
find api/test web/tests web/src shared -name node_modules -prune -o -type f \( -name '*.test.*' -o -name '*.spec.*' \) -print 2>/dev/null |
  while IFS= read -r f; do grep -ohwE "$ID" "$f"; done | sort -u >"$tmp/refs"
comm -23 "$tmp/ids" "$tmp/refs" >"$tmp/unref"
grep -vE '^(#|$)' "$base" | sort -u >"$tmp/base"

if [ "$1" = "--list" ]; then cat "$tmp/unref"; exit 0; fi

new=$(comm -23 "$tmp/unref" "$tmp/base")
stale=$(comm -13 "$tmp/unref" "$tmp/base")
n=$(wc -l <"$tmp/unref" | tr -d ' ')
b=$(wc -l <"$tmp/base" | tr -d ' ')
echo "pntc: $(wc -l <"$tmp/ids" | tr -d ' ') IDs, $n without a test (baseline $b)"
fail=0
if [ -n "$new" ]; then
  echo "::error::PNTC IDs without a test: $(echo $new). Reference each ID in a test name or '// PNTC: ID' comment, or mark a truly manual scenario [manual] in docs/pntc. Do not add to the baseline." >&2
  fail=1
fi
if [ -n "$stale" ]; then
  echo "::error::Baseline lists IDs that now have a test, are manual, or were removed: $(echo $stale). Delete them from $base (it may only shrink)." >&2
  fail=1
fi
exit $fail
