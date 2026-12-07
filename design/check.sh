#!/bin/sh
# Design guardrail (#91). Usage: design/check.sh [dir ...]  (default: landing/src)
# Fails (exit 1) and prints file:line for each forbidden pattern. Rules: docs/design-system.md.
[ $# -eq 0 ] && set -- landing/src
fail=0
for dir in "$@"; do
  [ -d "$dir" ] || { echo "not a directory: $dir" >&2; exit 2; }
  for f in $(find "$dir" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.css' \) ! -path '*/design/tokens.css' | sort); do
    # #000 / #0000 are mask alpha values (receipt zigzag), not palette colors: blanked before matching.
    out=$(sed -E 's/#0{3,4}([^0-9A-Za-z]|$)/ \1/g' "$f" | grep -nE \
      -e 'rounded-(md|lg|xl|2xl|full)' \
      -e 'shadow-' \
      -e 'text-zinc-(500|600)' \
      -e '\[#[0-9A-Fa-f]{3,8}\]' \
      -e '#[0-9A-Fa-f]{3,8}([^0-9A-Za-z_-]|$)') && {
      echo "$out" | sed "s|^|$f:|"
      fail=1
    }
  done
done
[ $fail -eq 0 ] || echo "design guardrail failed: use tokens from design/tokens.css (see docs/design-system.md)" >&2
exit $fail
