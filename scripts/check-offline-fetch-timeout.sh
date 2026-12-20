#!/bin/sh
# Offline network-timeout gate (#462). In web/src/offline/** (non-test), every
# network call (fetch(, apiFetch(, authAxiosInstance., axios., XMLHttpRequest,
# sendBeacon) must show `signal` or `timeout` within the call (this line + next 6),
# or carry `// no-timeout: <reason>` on the same or previous line. A call with no
# deadline can hang the sync queue forever (PR #456).
# Usage: scripts/check-offline-fetch-timeout.sh [--self-test]
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

if [ "$1" = "--self-test" ]; then
	t=$(mktemp -d) || exit 2
	trap 'rm -rf "$t"' EXIT
	mkdir -p "$t/web/src/offline"
	f="$t/web/src/offline/a.ts"
	run() { OFFLINE_FETCH_ROOT=$t sh "$self" >/dev/null 2>&1; }
	chk() { # expect(0|1) label, content on stdin
		cat >"$f"
		run
		[ $? -eq "$1" ] || { echo "self-test: $2" >&2; exit 1; }
	}
	echo 'const x = 1;' | chk 0 "clean file rejected"
	echo 'await fetch("/x");' | chk 1 "bare fetch not rejected"
	echo 'await apiFetch("/x");' | chk 1 "bare apiFetch not rejected"
	echo 'await authAxiosInstance.get("/x");' | chk 1 "bare axios call not rejected"
	printf '%s\n' 'await fetch("/x", {' '	signal: AbortSignal.timeout(5000),' '});' | chk 0 "fetch with signal rejected"
	printf '%s\n' '// no-timeout: streamed, caller aborts' 'await fetch("/x");' | chk 0 "allowlisted fetch rejected"
	printf '%s\n' 'import { authAxiosInstance } from "../lib/api/client";' '// fetch(x) docs' | chk 0 "import/comment rejected"
	echo 'await fetch("/x");' >"$t/web/src/offline/a.test.ts"
	rm "$f"
	run || { echo "self-test: test file scanned" >&2; exit 1; }
	echo "self-test ok"
	exit 0
fi

cd "${OFFLINE_FETCH_ROOT:-$(dirname "$0")/..}" || exit 2
bad=$(find web/src/offline -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.*' 2>/dev/null | sort |
	while IFS= read -r f; do
		awk -v f="$f" '
			{ line[NR] = $0 }
			END {
				for (i = 1; i <= NR; i++) {
					s = line[i]
					if (s ~ /^[[:space:]]*(\/\/|\*|\/\*|import )/) continue
					if (s !~ /(^|[^A-Za-z0-9_])(fetch|apiFetch)\(|authAxiosInstance\.|(^|[^A-Za-z0-9_])axios\.|XMLHttpRequest|sendBeacon/) continue
					if (s ~ /no-timeout:/ || line[i-1] ~ /no-timeout:/) continue
					ok = 0
					for (j = i; j <= i + 6 && j <= NR; j++) if (line[j] ~ /[Ss]ignal|[Tt]imeout/) ok = 1
					if (!ok) print f ":" i ": " s
				}
			}' "$f"
	done)
if [ -n "$bad" ]; then
	echo "::error::network call without timeout/signal in web/src/offline (add AbortSignal.timeout, or '// no-timeout: <reason>'):" >&2
	echo "$bad" >&2
	exit 1
fi
echo "offline fetch timeout gate clean"
