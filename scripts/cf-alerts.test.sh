#!/usr/bin/env bash
# Self-check for cf-alerts.sh with a mocked curl (no network). Usage: bash scripts/cf-alerts.test.sh
set -eu
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
cat > "$d/curl" <<'M'
#!/usr/bin/env bash
m=GET; for a in "$@"; do [ "$p" = -X ] && m=$a; p=$a; done
echo "$m" >> "$CALLS"
[ "$m" = GET ] && { echo "$LIST"; exit 0; }
echo '{"success":true,"result":{}}'
M
chmod +x "$d/curl"
run() { PATH="$d:$PATH" CALLS="$d/calls" LIST="$1" CF_API_TOKEN=t CF_ACCOUNT_ID=a ALERT_EMAIL=e@x.io bash "$(dirname "$0")/cf-alerts.sh" --apply; }
: > "$d/calls"; out=$(run '{"success":true,"result":[]}')
[ "$out" = "created: pos-kasir 5xx errors" ] && [ "$(tr '\n' ' ' < "$d/calls")" = "GET POST " ] || { echo "FAIL create"; exit 1; }
: > "$d/calls"; out=$(run '{"success":true,"result":[{"id":"p1","name":"pos-kasir 5xx errors"}]}')
[ "$out" = "updated: pos-kasir 5xx errors" ] && [ "$(tr '\n' ' ' < "$d/calls")" = "GET PUT " ] || { echo "FAIL update"; exit 1; }
b=$(ALERT_HOST_SUFFIX=lokakas.agprastyo.com bash "$(dirname "$0")/cf-alerts.sh" 2>/dev/null | jq -r '.filters.selectors[0]')
case "$b" in *"AND clientRequestHttpHost LIKE '%lokakas.agprastyo.com'") ;; *) echo "FAIL host"; exit 1 ;; esac
echo ok
