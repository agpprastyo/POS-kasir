#!/usr/bin/env bash
# Toggle Cloudflare Bot Fight Mode on the zone for the CI smoke jobs (#453).
# Usage: scripts/cf-botfight.sh off|on
# Needs CF_BOTFIGHT_TOKEN (zone-scoped, Bot Management edit). Without it: warning, no change,
# `enabled=false` in $GITHUB_OUTPUT. `off` first re-enables BFM if a dead run left it OFF.
set -eu

ZONE=${CF_ZONE_ID:-b06d4dc6bf7469045844473aef494926}
url=https://api.cloudflare.com/client/v4/zones/$ZONE/bot_management
out=${GITHUB_OUTPUT:-/dev/null}

case "${1:-}" in
  off|on) ;;
  *) echo "usage: $0 off|on" >&2; exit 2 ;;
esac

if [ -z "${CF_BOTFIGHT_TOKEN:-}" ]; then
  echo "::warning::Bot Fight Mode toggle skipped: secret CF_BOTFIGHT_TOKEN is not set. Smoke may be challenged. Setup: docs/operations.md (#453)."
  echo "enabled=false" >> "$out"
  exit 0
fi
echo "enabled=true" >> "$out"

cf() {
  curl -sS --fail-with-body --retry 3 -H "Authorization: Bearer $CF_BOTFIGHT_TOKEN" -H "Content-Type: application/json" "$@"
}

get() { cf "$url" | jq -r '.result.fight_mode'; }

set_mode() {
  cf -X PUT -d "{\"fight_mode\":$1}" "$url" > /dev/null
  now=$(get)
  [ "$now" = "$1" ] || { echo "::error::Bot Fight Mode is $now, expected $1"; exit 1; }
  echo "Bot Fight Mode fight_mode=$now"
}

cur=$(get)
case "$cur" in true|false) ;; *) echo "::error::cannot read fight_mode (got '$cur')"; exit 1 ;; esac
echo "Bot Fight Mode at start: fight_mode=$cur"

if [ "$1" = on ]; then
  set_mode true
else
  [ "$cur" = false ] && { echo "::warning::Bot Fight Mode was already OFF (previous run died?). Re-enabling before the toggle."; set_mode true; }
  set_mode false
  sleep "${BFM_SETTLE:-20}" # edge propagation; first login after OFF was challenged without it
fi
