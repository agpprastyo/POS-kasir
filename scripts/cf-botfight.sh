#!/usr/bin/env bash
# Toggle Cloudflare Bot Fight Mode on the zone for the CI smoke jobs (#453).
# Usage: scripts/cf-botfight.sh off|on
# Needs CF_BOTFIGHT_TOKEN (zone-scoped, Zone > Bot Management > Edit). Without it: warning, no change,
# `enabled=false` in $GITHUB_OUTPUT. `off` first re-enables BFM if a dead run left it OFF.
# `on` never reads first: it PUTs true (3 tries, read-back each) so restore works from any state.
# Every other bot_management field is logged before/after; `off` fails if any changed (PUT must not alter them).
set -euo pipefail

ZONE=${CF_ZONE_ID:-31ec737ca7f898761d2881bf0a0373fd}
url=https://api.cloudflare.com/client/v4/zones/$ZONE/bot_management
out=${GITHUB_OUTPUT:-/dev/null}
snap=${RUNNER_TEMP:-/tmp}/bfm-other-fields.json
others='del(.fight_mode, .using_latest_model)'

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
  curl -sS --fail-with-body --retry 3 --max-time 30 -H "Authorization: Bearer $CF_BOTFIGHT_TOKEN" -H "Content-Type: application/json" "$@"
}

# Sets fight_mode=$1, reads back; up to 3 tries.
set_mode() {
  local i now
  for i in 1 2 3; do
    cf -X PUT -d "{\"fight_mode\":$1}" "$url" > /dev/null || true
    now=$(cf "$url" | jq -r '.result.fight_mode') || now=
    if [ "$now" = "$1" ]; then echo "Bot Fight Mode fight_mode=$now"; return 0; fi
    echo "::warning::Bot Fight Mode is '$now', expected $1 (try $i/3)"
    sleep 2
  done
  echo "::error::Bot Fight Mode did not reach fight_mode=$1"
  return 1
}

if [ "$1" = on ]; then
  rc=0
  set_mode true || rc=$?
  after=$(cf "$url" | jq -S -c ".result | $others") || after=
  echo "bot_management other fields after restore: $after"
  if [ -f "$snap" ] && [ "$after" != "$(cat "$snap")" ]; then
    echo "::warning::bot_management fields other than fight_mode differ from the start of the job. Check the Bots settings."
  fi
  exit "$rc"
fi

res=$(cf "$url")
cur=$(jq -r '.result.fight_mode' <<< "$res")
case "$cur" in true|false) ;; *) echo "::error::cannot read fight_mode (got '$cur')"; exit 1 ;; esac
echo "Bot Fight Mode at start: fight_mode=$cur"
if [ "$cur" = false ]; then
  echo "::warning::Bot Fight Mode was already OFF (previous run died?). Re-enabling before the toggle."
  set_mode true
  res=$(cf "$url")
fi
before=$(jq -S -c ".result | $others" <<< "$res")
echo "$before" > "$snap"
echo "bot_management other fields before: $before"
set_mode false
after=$(cf "$url" | jq -S -c ".result | $others")
echo "bot_management other fields after:  $after"
[ "$before" = "$after" ] || { echo "::error::PUT changed bot_management fields other than fight_mode"; exit 1; }
sleep "${BFM_SETTLE:-20}" # edge propagation; first login after OFF was challenged without it
