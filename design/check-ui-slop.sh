#!/bin/sh
# UI Slop & Mobile-First Static Guardrail (traced to #840-#859).
# Usage:
#   sh design/check-ui-slop.sh --self-test
#   sh design/check-ui-slop.sh --list [dir ...]
#   sh design/check-ui-slop.sh --print-baseline [dir ...]
#   sh design/check-ui-slop.sh [--baseline <file> | --strict] [dir ...]
#
# Ratchet model (PNTC scenarios live in Linear PNTC docs, LokaKas CE):
# - Every violation is keyed as "<file> <rule> <count>" in the baseline file.
# - New violations or higher counts in any file FAIL immediately (exit 1).
# - Stale entries whose count dropped or hit 0 FAIL with instructions to shrink the baseline.
# - Escape hatch for genuinely justified cases: put
#   "// ui-guard-ignore: <rule-id> (<reason>)" on the same or previous line.
# Rules & rationale: docs/design-system.md.

set -eu

self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")

if [ "${1:-}" = "--self-test" ]; then
	t=$(mktemp -d) || exit 2
	trap 'rm -rf "$t"' EXIT
	mkdir -p "$t/web/src/components" "$t/web/src/components/ui" "$t/web/src/lib/locales" "$t/design"
	base="$t/design/base.txt"
	: >"$base"

	run_strict() { UI_SLOP_ROOT="$t" sh "$self" --strict web/src >/dev/null 2>&1; }
	run_base() { UI_SLOP_ROOT="$t" sh "$self" --baseline "$base" web/src >/dev/null 2>&1; }
	chk_tsx() {
		expect="$1"; label="$2"
		cat >"$t/web/src/components/Sample.tsx"
		rc=0
		run_strict || rc=$?
		[ "$rc" -eq "$expect" ] || { echo "self-test failed ($label): got $rc expected $expect" >&2; exit 1; }
	}

	# Clean component must pass
	printf '%s\n' \
		'export function Clean() {' \
		'  return <input type="number" inputMode="numeric" className="rounded-sharp border border-hairline bg-card text-foreground transition-colors focus-visible:ring-ring" />;' \
		'}' | chk_tsx 0 "clean component rejected"

	# Each forbidden rule must fail
	echo 'const a = "focus-visible:ring-ring/50";' | chk_tsx 1 "translucent-focus-ring not caught"
	echo 'const a = "text-emerald-500";' | chk_tsx 1 "raw-palette-color not caught"
	echo 'const a = "bg-white";' | chk_tsx 1 "bg-white not caught"
	echo 'const a = "bg-linear-to-br from-primary/5";' | chk_tsx 1 "gradient not caught"
	echo 'const a = "blur-3xl";' | chk_tsx 1 "blur blob not caught"
	echo 'const a = "backdrop-blur-sm";' | chk_tsx 1 "backdrop-blur-sm not caught"
	echo 'const a = "transition-all";' | chk_tsx 1 "transition-all not caught"
	echo 'const a = "group-hover:scale-105";' | chk_tsx 1 "scale-hover-slop not caught"
	echo 'const a = "animate-pulse";' | chk_tsx 1 "pulse-or-bounce not caught"
	echo 'const a = "uppercase tracking-widest";' | chk_tsx 1 "tracked-uppercase not caught"
	echo 'const a = "font-extrabold";' | chk_tsx 1 "font-extrabold not caught"
	echo 'const a = "text-[0.625rem]";' | chk_tsx 1 "micro-text not caught"
	echo 'const a = "https://github.com/shadcn.png";' | chk_tsx 1 "external-demo-asset not caught"
	echo '<Search className="absolute left-2.5 top-2.5 h-4 w-4" />' | chk_tsx 1 "misaligned-input-icon not caught"
	printf '%s\n' '<Input' '  type="number"' '  min={0}' '/>' | chk_tsx 1 "number-input-no-inputmode not caught"
	echo '<div className="divide-y border border-hairline md:hidden">' | chk_tsx 1 "divide-y-mobile-card-list not caught"
	echo '<CardFooter className="border-t bg-muted/20">' | chk_tsx 1 "cramped-card-footer not caught"
	rm -f "$t/web/src/components/Sample.tsx"
	mkdir -p "$t/web/src/routes"
	echo '<TabsList className="grid grid-cols-2">' >"$t/web/src/routes/SampleRoute.tsx"
	run_strict && { echo "self-test failed (tabs-list-mobile-full-width not caught)" >&2; exit 1; }
	echo '<TabsList className="w-full md:w-fit">' >"$t/web/src/routes/SampleRoute.tsx"
	run_strict || { echo "self-test failed (valid TabsList w-full rejected)" >&2; exit 1; }
	rm -f "$t/web/src/routes/SampleRoute.tsx"

	# Inline allowlist must pass
	printf '%s\n' '// ui-guard-ignore: transition-all (Radix animated progress bar)' 'const a = "transition-all";' | chk_tsx 0 "ui-guard-ignore rejected"

	# Skeleton animate-pulse must be allowed
	rm -f "$t/web/src/components/Sample.tsx"
	echo 'export const S = () => <div className="animate-pulse bg-muted" />;' >"$t/web/src/components/ui/skeleton.tsx"
	run_strict || { echo "self-test failed (skeleton animate-pulse rejected)" >&2; exit 1; }

	# Locale exclamation check
	printf '%s\n' '{ "title": "Aduh!" }' >"$t/web/src/lib/locales/id.json"
	run_strict && { echo "self-test failed (locale-exclamation not caught)" >&2; exit 1; }

	# Ratchet baseline checks
	UI_SLOP_ROOT="$t" sh "$self" --print-baseline web/src >"$base"
	run_base || { echo "self-test failed (baselined state rejected)" >&2; exit 1; }

	# Adding a new violation must fail ratchet
	echo 'const b = "font-extrabold";' >"$t/web/src/components/NewSlop.tsx"
	run_base && { echo "self-test failed (new violation not rejected by ratchet)" >&2; exit 1; }
	rm -f "$t/web/src/components/NewSlop.tsx"

	# Fixing a baselined violation without shrinking baseline must fail (stale baseline)
	printf '%s\n' '{ "title": "Terjadi kesalahan" }' >"$t/web/src/lib/locales/id.json"
	run_base && { echo "self-test failed (stale baseline not rejected)" >&2; exit 1; }

	# Test files must be skipped
	: >"$base"
	echo 'const b = "font-extrabold";' >"$t/web/src/components/Sample.test.tsx"
	run_base || { echo "self-test failed (test file scanned)" >&2; exit 1; }

	echo "ui-slop guardrail self-test ok"
	exit 0
fi

mode="check"
baseline=""
while [ $# -gt 0 ]; do
	case "$1" in
		--list)
			mode="list"
			shift
			;;
		--print-baseline)
			mode="print-baseline"
			shift
			;;
		--strict)
			baseline="__STRICT__"
			shift
			;;
		--baseline)
			shift
			[ $# -gt 0 ] || { echo "missing argument for --baseline" >&2; exit 2; }
			baseline="$1"
			shift
			;;
		--)
			shift
			break
			;;
		-*)
			echo "unknown option: $1" >&2
			exit 2
			;;
		*)
			break
			;;
	esac
done

if [ $# -eq 0 ]; then
	set -- web/src landing/src
fi

root="${UI_SLOP_ROOT:-$(dirname "$0")/..}"
cd "$root" || exit 2

tmp=$(mktemp -d) || exit 2
trap 'rm -rf "$tmp"' EXIT

# Scan all target directories into raw findings: "<file>\t<line>\t<rule>\t<snippet>"
: >"$tmp/raw"

for dir in "$@"; do
	[ -d "$dir" ] || { echo "not a directory: $dir" >&2; exit 2; }
	find "$dir" -type f \
		\( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' -o -name '*.css' -o -name '*.json' \) \
		! -name '*.test.*' ! -name '*.spec.*' ! -path '*design/tokens.css' | sort |
	while IFS= read -r f; do
		case "$f" in
			*.json)
				case "$f" in
					*/locales/*.json) ;;
					*) continue ;;
				esac
				;;
		esac
		awk -v f="$f" '
			function ignored(idx, rule) {
				pat = "ui-guard-ignore:[[:space:]]*" rule "([^A-Za-z0-9_-]|$)"
				if (line[idx] ~ pat) return 1
				if (idx > 1 && line[idx - 1] ~ pat) return 1
				return 0
			}
			function emit(idx, rule, txt) {
				if (ignored(idx, rule)) return
				gsub(/^[[:space:]]+/, "", txt)
				if (length(txt) > 100) txt = substr(txt, 1, 100) "..."
				printf "%s\t%d\t%s\t%s\n", f, idx, rule, txt
			}
			{ line[NR] = $0 }
			END {
				is_json = (f ~ /\.json$/)
				is_tsx = (f ~ /\.(tsx|jsx)$/)
				is_skeleton = (f ~ /\/ui\/skeleton\.tsx$/)

				for (i = 1; i <= NR; i++) {
					s = line[i]
					if (is_json) {
						if (s ~ /github\.com\/shadcn\.png|dundermifflin\.com/)
							emit(i, "external-demo-asset", s)
						if (s ~ /:[[:space:]]*"[^"]*![^"]*"/)
							emit(i, "locale-exclamation", s)
						continue
					}

					# Skip single-line comments, JSDoc lines, and import statements
					if (s ~ /^[[:space:]]*(\/\/|\*|\/\*|import[[:space:]])/) continue

					# Strip trailing inline // comment (avoid stripping https://)
					code = s
					gsub(/[[:space:]]\/\/.*$/, "", code)

					if (code ~ /ring-ring\/[0-9]/)
						emit(i, "translucent-focus-ring", code)

					if (code ~ /(^|[^A-Za-z0-9_-])(text|bg|border|ring|fill|stroke)-(slate|gray|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}([^A-Za-z0-9_-]|$)/ || code ~ /(^|[^A-Za-z0-9_-])(bg-white|text-black)([^A-Za-z0-9_\/-]|$)/)
						emit(i, "raw-palette-color", code)

					if (code ~ /(^|[^A-Za-z0-9_-])(bg-(linear|gradient)-to-|blur-(xl|2xl|3xl)|backdrop-blur-(sm|md|lg|xl|2xl|3xl))/)
						emit(i, "gradient-or-blur-blob", code)

					if (code ~ /(^|[^A-Za-z0-9_-])transition-all([^A-Za-z0-9_-]|$)/)
						emit(i, "transition-all", code)

					if (code ~ /(group-)?hover:scale-1(0[5-9]|[1-9][0-9])/)
						emit(i, "scale-hover-slop", code)

					if (!is_skeleton && code ~ /(^|[^A-Za-z0-9_-])animate-(pulse|bounce)([^A-Za-z0-9_-]|$)/)
						emit(i, "pulse-or-bounce", code)

					if (code ~ /(^|[^A-Za-z0-9_-])tracking-widest([^A-Za-z0-9_-]|$)/ || (code ~ /(^|[^A-Za-z0-9_-])uppercase([^A-Za-z0-9_-]|$)/ && code ~ /(^|[^A-Za-z0-9_-])tracking-wider([^A-Za-z0-9_-]|$)/))
						emit(i, "tracked-uppercase", code)

					if (code ~ /(^|[^A-Za-z0-9_-])font-extrabold([^A-Za-z0-9_-]|$)/)
						emit(i, "font-extrabold", code)

					if (code ~ /text-\[(0\.625rem|10px|9px|8px)\]/)
						emit(i, "micro-text", code)

					if (code ~ /github\.com\/shadcn\.png|dundermifflin\.com/)
						emit(i, "external-demo-asset", code)

					if (code ~ /(^|[^A-Za-z0-9_-])absolute([^A-Za-z0-9_-]|$)/ && code ~ /(^|[^A-Za-z0-9_-])top-2\.5([^A-Za-z0-9_-]|$)/ && code !~ /peer-data-\[size=lg\]/)
						emit(i, "misaligned-input-icon", code)

					if (is_tsx && code ~ /type=["\x27]number["\x27]/) {
						has_im = 0
						start = i - 4; if (start < 1) start = 1
						stop = i + 8; if (stop > NR) stop = NR
						for (j = start; j <= stop; j++) {
							if (line[j] ~ /input[Mm]ode[[:space:]]*=/) { has_im = 1; break }
						}
						if (!has_im) emit(i, "number-input-no-inputmode", code)
					}

					if (is_tsx && ((code ~ /(^|[^A-Za-z0-9_-])divide-y([^A-Za-z0-9_-]|$)/ && code ~ /(^|[^A-Za-z0-9_-])md:hidden([^A-Za-z0-9_-]|$)/) || (code ~ /(^|[^A-Za-z0-9_-])md:hidden([^A-Za-z0-9_-]|$)/ && code ~ /(^|[^A-Za-z0-9_-])divide-y([^A-Za-z0-9_-]|$)/)))
						emit(i, "divide-y-mobile-card-list", code)

					if (is_tsx && code ~ /<CardFooter/ && code ~ /border-t/ && code ~ /bg-muted\/20/)
						emit(i, "cramped-card-footer", code)

					if (is_tsx && f ~ /\/routes\// && code ~ /<TabsList([^A-Za-z0-9_]|$)/) {
						has_wfull = 0
						stop = i + 4; if (stop > NR) stop = NR
						for (j = i; j <= stop; j++) {
							if (line[j] ~ /(^|[^A-Za-z0-9_-])w-full([^A-Za-z0-9_-]|$)/) { has_wfull = 1; break }
							if (line[j] ~ />/) break
						}
						if (!has_wfull) emit(i, "tabs-list-mobile-full-width", code)
					}
				}
			}
		' "$f" >>"$tmp/raw"
	done
done

# Aggregate to sorted "<file> <rule> <count>"
awk -F '\t' '{ c[$1 " " $3]++ } END { for (k in c) print k " " c[k] }' "$tmp/raw" | sort >"$tmp/current"

if [ "$mode" = "list" ]; then
	awk -F '\t' '{ printf "%s:%s: [%s] %s\n", $1, $2, $3, $4 }' "$tmp/raw"
	exit 0
fi

if [ "$mode" = "print-baseline" ]; then
	cat "$tmp/current"
	exit 0
fi

total=$(wc -l <"$tmp/raw" | tr -d ' ')

if [ "$baseline" = "__STRICT__" ] || [ -z "$baseline" ]; then
	if [ "$total" -gt 0 ]; then
		awk -F '\t' '{ printf "%s:%s: [%s] %s\n", $1, $2, $3, $4 }' "$tmp/raw" >&2
		echo "::error::ui-slop guardrail failed: $total violation(s) found (see docs/design-system.md)" >&2
		exit 1
	fi
	echo "ui-slop guardrail clean (0 violations)"
	exit 0
fi

[ -f "$baseline" ] || { echo "missing baseline file: $baseline" >&2; exit 2; }
grep -vE '^(#|[[:space:]]*$)' "$baseline" | sort >"$tmp/base" || : >"$tmp/base"

awk -v raw="$tmp/raw" -v basefile="$baseline" '
	NR == FNR {
		key = $1 " " $2
		base[key] = $3 + 0
		next
	}
	{
		key = $1 " " $2
		curr[key] = $3 + 0
	}
	END {
		fail = 0
		for (k in curr) {
			b = (k in base) ? base[k] : 0
			if (curr[k] > b) {
				new_viol[k] = curr[k] - b
				fail = 1
			}
		}
		for (k in base) {
			c = (k in curr) ? curr[k] : 0
			if (c < base[k]) {
				stale[k] = c
				fail = 1
			}
		}

		if (fail) {
			# Print offending source lines for new/increased violations
			while ((getline line < raw) > 0) {
				split(line, a, "\t")
				k = a[1] " " a[3]
				if (k in new_viol) {
					printf "%s:%s: [%s] %s\n", a[1], a[2], a[3], a[4] > "/dev/stderr"
				}
			}
			close(raw)
			for (k in new_viol) {
				printf "::error::New UI slop violation (%s): count %d > baseline %d. Fix it instead of raising %s.\n", k, curr[k], ((k in base) ? base[k] : 0), basefile > "/dev/stderr"
			}
			for (k in stale) {
				printf "::error::Stale baseline entry (%s): count dropped from %d to %d. Shrink %s (run: sh design/check-ui-slop.sh --print-baseline ...).\n", k, base[k], stale[k], basefile > "/dev/stderr"
			}
			exit 1
		}
		base_total = 0
		for (k in base) base_total += base[k]
		printf "ui-slop guardrail ok (%d baselined violation(s), 0 new)\n", base_total
	}
' "$tmp/base" "$tmp/current"
