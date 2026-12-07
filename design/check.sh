#!/bin/sh
# Design guardrail (#91). Usage: design/check.sh [dir ...]  (default: landing/src)
# Fails (exit 1) and prints file:line for each forbidden pattern. Rules: docs/design-system.md.
[ $# -eq 0 ] && set -- landing/src
fail=0
# Newline-only splitting, no globbing: file names with spaces stay intact.
set -f
IFS='
'
for dir in "$@"; do
  [ -d "$dir" ] || { echo "not a directory: $dir" >&2; exit 2; }
  for f in $(find "$dir" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' -o -name '*.css' -o -name '*.html' \) ! -path '*design/tokens.css' | sort); do
    grep -HnE \
      -e 'rounded-((t|b|l|r|s|e|tl|tr|bl|br)-)?(md|lg|xl|2xl|3xl|full)' \
      -e 'rounded-\[' \
      -e 'shadow-' \
      -e 'text-zinc-(500|600)' \
      -e '\[#[0-9A-Fa-f]{3,8}\]' \
      -e '(rgba?|hsla?|oklch)\(' "$f" && fail=1
    # Bare hex literals. Before matching: drop // line comments ("// see #123"), in-page links
    # (href="#add"), and blank #000/#0000 (alpha masks, e.g. receipt zigzag).
    # The char before # must not be a letter, digit, & or / (skips "a#abc123", "&#169;", URL fragments).
    out=$(sed -E -e 's,(^|[[:space:]])//.*,,' -e 's/href=["'"'"'{`]*#//g' -e 's/#0{3,4}([^0-9A-Za-z]|$)/ \1/g' "$f" |
      grep -nE '(^|[^0-9A-Za-z&/[])#[0-9A-Fa-f]{3,8}([^0-9A-Za-z_-]|$)') && {
      echo "$out" | sed "s|^|$f:|"
      fail=1
    }
  done
done
[ $fail -eq 0 ] || echo "design guardrail failed: use tokens from design/tokens.css (see docs/design-system.md)" >&2
exit $fail
