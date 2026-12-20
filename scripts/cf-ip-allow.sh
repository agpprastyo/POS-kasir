#!/usr/bin/env bash
# Keep ONE Cloudflare IP Access Rule (mode whitelist) for this machine's current egress IP (#491).
# Whitelist exempts the IP from Bot Fight Mode zone-wide; the smoke runner (dynamic home IP) calls
# this as the first CI step. Idempotent. Dry-run by default (no writes); --apply to change.
# Usage: scripts/cf-ip-allow.sh [--apply]
# Env: CF_ZONE_ID (required), CF_API_TOKEN (Zone > Firewall Services > Edit) or CF_API_TOKEN_FILE.
#      Optional: CF_IP_NOTE (default "lokakas-smoke runner"), CF_EGRESS_IP (skip detection).
# Rules with the note and another IP (or another mode) are deleted after the new one exists.
# The token is passed to curl through a config fd, never argv and never printed.
set -euo pipefail

NOTE=${CF_IP_NOTE:-lokakas-smoke runner}
apply=0
case "${1:-}" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: $0 [--apply]" >&2; exit 2 ;;
esac

: "${CF_ZONE_ID:?CF_ZONE_ID is required}"
case "$CF_ZONE_ID" in *[!0-9a-f]*) echo "CF_ZONE_ID must be a 32-char hex id" >&2; exit 2 ;; esac

token=${CF_API_TOKEN:-}
if [ -z "$token" ] && [ -n "${CF_API_TOKEN_FILE:-}" ]; then
  [ -r "$CF_API_TOKEN_FILE" ] || { echo "::error::cannot read CF_API_TOKEN_FILE" >&2; exit 1; }
  token=$(<"$CF_API_TOKEN_FILE")
fi
if [ -z "$token" ] && [ "$apply" = 1 ]; then
  echo "::error::CF_API_TOKEN (or CF_API_TOKEN_FILE) is not set on this machine. Setup: docs/operations.md (#491)." >&2
  exit 1
fi

ip=${CF_EGRESS_IP:-$(curl -sS --fail --retry 3 --max-time 15 https://api.ipify.org)} \
  || { echo "::error::cannot detect egress IP (api.ipify.org)" >&2; exit 1; }
if [[ $ip =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then target=ip
elif [[ $ip =~ ^[0-9a-fA-F:]+$ && $ip == *:* ]]; then target=ip6
else echo "::error::egress IP looks invalid: '$ip'" >&2; exit 1; fi
echo "Egress IP: $ip ($target)"
if [ "$target" = ip ] && curl -s -o /dev/null --max-time 5 https://api6.ipify.org; then
  echo "::warning::IPv6 egress also works; the rule covers IPv4 only. Disable IPv6 for the runner user or smoke may still be challenged."
fi

base=https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/firewall/access_rules/rules
cf() {
  curl -sS --fail-with-body --retry 3 --max-time 30 -H "Content-Type: application/json" \
    --config <(printf 'header = "Authorization: Bearer %s"\n' "$token") "$@"
}

if [ -z "$token" ]; then
  echo "DRY-RUN (no token, cannot read existing rules): would create whitelist $target $ip note '$NOTE'"
  exit 0
fi

res=$(cf -G --data-urlencode "notes=$NOTE" --data-urlencode "per_page=100" "$base")
# exact note match (API filter is substring); keep the one rule that already fits
rules=$(jq -c --arg n "$NOTE" '[.result[] | select(.notes == $n)]' <<< "$res")
keep=$(jq -r --arg ip "$ip" --arg t "$target" \
  '[.[] | select(.mode == "whitelist" and .configuration.target == $t and .configuration.value == $ip)][0].id // empty' <<< "$rules")
stale=$(jq -r --arg k "$keep" '.[] | select(.id != $k) | "\(.id) \(.mode) \(.configuration.target) \(.configuration.value)"' <<< "$rules")

if [ -n "$keep" ]; then
  echo "Rule already present: $keep"
elif [ "$apply" = 1 ]; then
  body=$(jq -n --arg ip "$ip" --arg t "$target" --arg n "$NOTE" \
    '{mode: "whitelist", configuration: {target: $t, value: $ip}, notes: $n}')
  id=$(cf -X POST -d "$body" "$base" | jq -er '.result.id')
  echo "Created rule: $id"
else
  echo "DRY-RUN: would create whitelist $target $ip note '$NOTE'"
fi

while read -r id mode t v; do
  [ -n "$id" ] || continue
  if [ "$apply" = 1 ]; then
    cf -X DELETE "$base/$id" > /dev/null
    echo "Deleted stale rule: $id ($mode $t $v)"
  else
    echo "DRY-RUN: would delete stale rule $id ($mode $t $v)"
  fi
done <<< "$stale"
[ "$apply" = 1 ] || echo "Dry-run only. Re-run with --apply to change Cloudflare."
