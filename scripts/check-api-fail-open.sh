#!/bin/sh
# Static guardrail: reject fail-open catch blocks in api/src/** that silently
# return `[]` or `true` (e.g. malformed JSON.parse dropping restrictions).
# Usage:
#   sh scripts/check-api-fail-open.sh --self-test
#   sh scripts/check-api-fail-open.sh [dir ...]
# Escape hatch for genuinely justified cases: put
#   "// fail-open-ignore: <reason>" on the catch or return line.

set -eu

self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

if [ "${1:-}" = "--self-test" ]; then
	t=$(mktemp -d) || exit 2
	trap 'rm -rf "$t"' EXIT
	mkdir -p "$t/api/src/lib"

	cat >"$t/api/src/lib/bad1.ts" <<'EOF'
export function f(raw: string) {
	try {
		return JSON.parse(raw);
	} catch {
		return [];
	}
}
EOF
	if sh "$self" "$t/api/src" >/dev/null 2>&1; then
		echo "self-test failed: catch { return []; } not caught" >&2
		exit 1
	fi

	rm -f "$t/api/src/lib/bad1.ts"
	cat >"$t/api/src/lib/bad2.ts" <<'EOF'
export function g() {
	try {
		return true;
	} catch {
		return true;
	}
}
EOF
	if sh "$self" "$t/api/src" >/dev/null 2>&1; then
		echo "self-test failed: catch { return true; } not caught" >&2
		exit 1
	fi

	rm -f "$t/api/src/lib/bad2.ts"
	cat >"$t/api/src/lib/good.ts" <<'EOF'
export function h(raw: string) {
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}
EOF
	if ! sh "$self" "$t/api/src" >/dev/null 2>&1; then
		echo "self-test failed: safe catch { return null; } rejected" >&2
		exit 1
	fi

	echo "api fail-open guardrail self-test ok"
	exit 0
fi

if [ $# -eq 0 ]; then
	set -- api/src
fi

tmp=$(mktemp) || exit 2
trap 'rm -rf "$tmp"' EXIT

for dir in "$@"; do
	[ -d "$dir" ] || { echo "not a directory: $dir" >&2; exit 2; }
	find "$dir" -type f -name '*.ts' ! -name '*.test.ts' | sort | while IFS= read -r f; do
		awk -v f="$f" '
			{ line[NR] = $0 }
			END {
				for (i = 1; i <= NR; i++) {
					if (line[i] ~ /catch[[:space:]]*(\([^)]*\))?[[:space:]]*\{/) {
						stop = i + 3
						if (stop > NR) stop = NR
						ignored = (line[i] ~ /fail-open-ignore:/)
						for (j = i + 1; j <= stop; j++) {
							if (line[j] ~ /fail-open-ignore:/) ignored = 1
							if (line[j] ~ /return[[:space:]]+(\[\]|true)[[:space:]]*;?/) {
								if (!ignored) {
									txt = line[j]
									gsub(/^[[:space:]]+/, "", txt)
									printf "%s:%d: [fail-open-catch] %s\n", f, j, txt
								}
								break
							}
							if (line[j] ~ /\}/) break
						}
					}
				}
			}
		' "$f" >>"$tmp"
	done
done

if [ -s "$tmp" ]; then
	cat "$tmp" >&2
	echo "::error::fail-open catch guardrail failed (do not return [] or true silently in catch)" >&2
	exit 1
fi

echo "api fail-open guardrail ok (0 violations)"
