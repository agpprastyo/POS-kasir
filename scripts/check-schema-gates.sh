#!/bin/sh
# Schema/test gates (#373). Fails on NEW violations only; existing ones are
# baselined in scripts/schema-gates-baseline.txt (may only shrink):
#   dup-index-schema:<name>:<count>   duplicate index()/uniqueIndex() name in schema.ts (#359)
#   dup-index-sql:<name>:<count>      duplicate CREATE INDEX name in migrations (#359)
#   real-money-schema:<col>:<count>   real("<col>") for a monetary column in schema.ts (#361)
#   real-money-sql:<col>:<count>      `<col>` real in migrations (#361)
#   setTimeout:<path>:<count>         setTimeout( calls in api/test (#363; use vi.waitFor)
#   bare-matcher:<path>:<count>       `.toBeNull;` style matcher never called, in api/test (#423)
# Not baselined (always fails): raw `INSERT INTO user (` in api/test outside api/test/helpers/ and
# migration-*.test.ts (pre-RBAC schema); use seedUser from api/test/helpers/seed.ts (#395).
# Also never baselined: `createDb(` anywhere in api/src/**/*.ts except the allowlist below; callers
# use createWorkspaceDb(c) / createWorkspaceDbFor(d1, id) from api/src/lib/db.ts so every query is
# workspace-scoped (#529, #540). Allowlist: db/, lib/db.ts, lib/betterAuth.ts (auth tables),
# lib/workspace.ts (memberships decide the workspace), routes/health.ts, cron.ts (instance-wide jobs).
# Run locally: sh scripts/check-schema-gates.sh
# Usage: scripts/check-schema-gates.sh [--self-test]
self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
MONETARY='price|cost|amount|total|cash'

if [ "$1" = "--self-test" ]; then
	t=$(mktemp -d) || exit 2
	trap 'rm -rf "$t"' EXIT
	mkdir -p "$t/api/src/db" "$t/api/src/routes" "$t/api/src/lib" "$t/api/src/middleware" "$t/api/drizzle" "$t/api/test" "$t/scripts"
	schema="$t/api/src/db/schema.ts"
	sql="$t/api/drizzle/0000.sql"
	testf="$t/api/test/a.test.ts"
	base="$t/scripts/schema-gates-baseline.txt"
	clean() {
		printf '%s\n' 'score: real("score"),' 'index("idx_ok").on(t.id),' >"$schema"
		printf '%s\n' 'CREATE INDEX `idx_ok` ON `t` (`id`);' '`score` real,' >"$sql"
		: >"$testf"
		: >"$base"
	}
	run() { SCHEMA_GATES_ROOT=$t sh "$self" >/dev/null 2>&1; }
	clean
	run || { echo "self-test: clean tree rejected" >&2; exit 1; }
	clean
	printf '%s\n' 'index("idx_dup").on(t.a),' 'index("idx_dup").on(t.b),' >"$schema"
	run && { echo "self-test: duplicate schema index not rejected" >&2; exit 1; }
	clean
	printf '%s\n' 'CREATE INDEX `idx_dup` ON `t` (`a`);' 'CREATE INDEX `idx_dup` ON `u` (`b`);' >"$sql"
	run && { echo "self-test: duplicate sql index not rejected" >&2; exit 1; }
	clean
	printf '%s\n' 'costPrice: real("cost_price"),' >"$schema"
	run && { echo "self-test: real monetary schema column not rejected" >&2; exit 1; }
	clean
	printf '%s\n' '`total_amount` real,' >"$sql"
	run && { echo "self-test: real monetary sql column not rejected" >&2; exit 1; }
	clean
	echo 'setTimeout(r, 1);' >"$testf"
	run && { echo "self-test: setTimeout in tests not rejected" >&2; exit 1; }
	clean
	printf '%s\n' 'expect(x)' '	.toBeNull;' >"$testf"
	run && { echo "self-test: bare matcher in tests not rejected" >&2; exit 1; }
	printf '%s\n' 'expect(x).toBeNull();' 'expect(x).not.toBe(1);' >"$testf"
	run || { echo "self-test: called matcher rejected" >&2; exit 1; }
	clean
	echo '.prepare("INSERT INTO user (id) VALUES (?)")' >"$testf"
	run && { echo "self-test: raw user insert in tests not rejected" >&2; exit 1; }
	mkdir -p "$t/api/test/helpers"
	: >"$testf"
	echo '.prepare("INSERT INTO user (id) VALUES (?)")' >"$t/api/test/helpers/seed.ts"
	echo '.prepare("INSERT INTO user (id) VALUES (?)")' >"$t/api/test/migration-over-data.test.ts"
	run || { echo "self-test: exempt raw user insert rejected" >&2; exit 1; }
	rm -rf "$t/api/test/helpers" "$t/api/test/migration-over-data.test.ts"
	clean
	echo 'const db = createDb(c.env.DB);' >"$t/api/src/routes/orders.ts"
	run && { echo "self-test: createDb in route not rejected" >&2; exit 1; }
	rm "$t/api/src/routes/orders.ts"
	echo 'const db = createDb(c.env.DB);' >"$t/api/src/lib/activity.ts"
	run && { echo "self-test: createDb in lib not rejected" >&2; exit 1; }
	rm "$t/api/src/lib/activity.ts"
	echo 'const db = createDb(c.env.DB);' >"$t/api/src/middleware/auth.ts"
	run && { echo "self-test: createDb in middleware not rejected" >&2; exit 1; }
	rm "$t/api/src/middleware/auth.ts"
	for f in routes/health cron lib/db lib/betterAuth lib/workspace db/index; do echo 'const db = createDb(c.env.DB);' >"$t/api/src/$f.ts"; done
	echo 'const db = createWorkspaceDb(c);' >"$t/api/src/routes/orders.ts"
	run || { echo "self-test: allowlisted/scoped caller rejected" >&2; exit 1; }
	rm -rf "$t/api/src/routes"
	mkdir -p "$t/api/src/routes"
	clean
	printf '%s\n' 'index("idx_dup").on(t.a),' 'index("idx_dup").on(t.b),' 'costPrice: real("cost_price"),' >"$schema"
	echo 'setTimeout(r, 1);' >"$testf"
	printf '%s\n' 'dup-index-schema:idx_dup:2 # #359' 'real-money-schema:cost_price:1 # #361' 'setTimeout:api/test/a.test.ts:1 # #363' >"$base"
	run || { echo "self-test: baselined violations rejected" >&2; exit 1; }
	echo 'setTimeout(r, 1);' >>"$testf"
	run && { echo "self-test: count increase over baseline not rejected" >&2; exit 1; }
	: >"$testf"
	run && { echo "self-test: stale baseline entry not rejected" >&2; exit 1; }
	echo "self-test ok"
	exit 0
fi

cd "${SCHEMA_GATES_ROOT:-$(dirname "$0")/..}" || exit 2
basefile=scripts/schema-gates-baseline.txt
[ -f "$basefile" ] || { echo "missing $basefile" >&2; exit 2; }
tmp=$(mktemp -d) || exit 2
trap 'rm -rf "$tmp"' EXIT

{
	# Duplicate index names within each source (schema and migrations are
	# the same indexes by design, so they are counted separately).
	grep -oE "(uniqueIndex|index)\([\"'][A-Za-z0-9_]+[\"']" api/src/db/schema.ts 2>/dev/null |
		sed -E "s/^[A-Za-z]+\([\"']//; s/[\"']$//" |
		sort | uniq -c | awk '$1>1 {print "dup-index-schema:" $2 ":" $1}'
	grep -hioE 'create (unique )?index (if not exists )?[`"]?[A-Za-z0-9_]+' api/drizzle/*.sql 2>/dev/null |
		awk '{print $NF}' | tr -d '`"' |
		sort | uniq -c | awk '$1>1 {print "dup-index-sql:" $2 ":" $1}'
	# real() columns whose name smells monetary; money is integer minor units here.
	grep -oE "real\([\"'][A-Za-z0-9_]+[\"']" api/src/db/schema.ts 2>/dev/null |
		sed -E "s/^real\([\"']//; s/[\"']$//" | grep -iE "$MONETARY" |
		sort | uniq -c | awk '{print "real-money-schema:" $2 ":" $1}'
	grep -hioE '[`"][A-Za-z0-9_]+[`"][[:space:]]+real([^A-Za-z0-9_]|$)' api/drizzle/*.sql 2>/dev/null |
		sed -E 's/^[`"]//; s/[`"].*$//' | grep -iE "$MONETARY" |
		sort | uniq -c | awk '{print "real-money-sql:" $2 ":" $1}'
	# setTimeout( in tests is flaky waiting; vi.waitFor asserts the condition instead.
	find api/test -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' \) 2>/dev/null | sort |
		while IFS= read -r f; do
			n=$(grep -o 'setTimeout(' "$f" | wc -l | tr -d ' ')
			[ "$n" -gt 0 ] && echo "setTimeout:$f:$n"
			# `.toBeNull;` without () asserts nothing.
			n=$(grep -cE '\.to[A-Z][A-Za-z]*[[:space:]]*;?[[:space:]]*$' "$f")
			[ "$n" -gt 0 ] && echo "bare-matcher:$f:$n"
		done
} | sort -u >"$tmp/actual"

# Raw user inserts break on every schema change (#376); seedUser owns the column list.
rawuser=$(grep -rniE 'insert[[:space:]]+into[[:space:]]+[`"]?user[`"]?[[:space:]]*\(' api/test --include='*.ts' 2>/dev/null |
	grep -vE '^api/test/(helpers/|migration-[^/]*\.test\.ts:)' || true)

# Everything in api/src goes through createWorkspaceDb / createWorkspaceDbFor, except the allowlist (see header).
rawdb=$(grep -rnE '\bcreateDb\(' api/src --include='*.ts' 2>/dev/null | grep -vE '^api/src/(db/|cron\.ts:|lib/(db|betterAuth|workspace)\.ts:|routes/health\.ts:)' || true)

sed 's/[[:space:]]*#.*$//; s/[[:space:]]*$//' "$basefile" | grep -v '^$' | sort -u >"$tmp/base"
sed -n 's/:\([0-9][0-9]*\)$//p' "$tmp/base" | uniq -d >"$tmp/dupbase"
fail=0
if [ -s "$tmp/dupbase" ]; then
	echo "::error::duplicate baseline keys in $basefile: $(tr '\n' ' ' <"$tmp/dupbase")" >&2
	fail=1
fi
new=$(comm -23 "$tmp/actual" "$tmp/base")
if [ -n "$new" ]; then
	echo "::error::new schema/test gate violation(s) not in $basefile (or count changed):" >&2
	echo "$new" >&2
	echo "Fix it, or baseline only if pre-existing (comment why; #359/#361/#363)." >&2
	fail=1
fi
if [ -n "$rawuser" ]; then
	echo "::error::raw INSERT INTO user ( in api/test; use seedUser from api/test/helpers/seed.ts (#395):" >&2
	echo "$rawuser" >&2
	fail=1
fi
if [ -n "$rawdb" ]; then
	echo "::error::createDb( in api/src outside the allowlist; use createWorkspaceDb(c) or createWorkspaceDbFor(d1, workspaceId) from api/src/lib/db.ts (#529, #540):" >&2
	echo "$rawdb" >&2
	fail=1
fi
stale=$(comm -13 "$tmp/actual" "$tmp/base")
if [ -n "$stale" ]; then
	echo "::error::stale baseline entr(ies) in $basefile; violation fixed, delete the line (baseline may only shrink):" >&2
	echo "$stale" >&2
	fail=1
fi
[ "$fail" -eq 0 ] && echo "schema gates clean ($(wc -l <"$tmp/actual" | tr -d ' ') baselined)"
exit "$fail"
