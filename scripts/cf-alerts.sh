#!/usr/bin/env bash
# Create/update the prod error alert policies (Cloudflare Notifications, custom_analytics monitors).
# Idempotent: policies are matched by name; existing ones are updated (PUT), missing ones created (POST).
# Default is dry-run (prints bodies, no network). Usage: scripts/cf-alerts.sh [--apply]
# Env: CF_API_TOKEN (Account > Notifications > Edit), CF_ACCOUNT_ID, ALERT_EMAIL.
# Optional: ALERT_5XX_COUNT (default 5 per 5m), ALERT_SPIKE_SENSITIVITY (z-score, default 3).
set -eu

ALERT_5XX_COUNT=${ALERT_5XX_COUNT:-5}
ALERT_SPIKE_SENSITIVITY=${ALERT_SPIKE_SENSITIVITY:-3}

apply=0
case "${1:-}" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: $0 [--apply]" >&2; exit 2 ;;
esac

for v in ALERT_5XX_COUNT ALERT_SPIKE_SENSITIVITY; do
  case "${!v}" in
    ''|*[!0-9]*) echo "$v must be a positive integer" >&2; exit 2 ;;
  esac
done

if [ "$apply" = 1 ]; then
  : "${CF_API_TOKEN:?CF_API_TOKEN is required}"
  : "${CF_ACCOUNT_ID:?CF_ACCOUNT_ID is required}"
  : "${ALERT_EMAIL:?ALERT_EMAIL is required}"
fi
CF_ACCOUNT_ID=${CF_ACCOUNT_ID:-ACCOUNT_ID}
ALERT_EMAIL=${ALERT_EMAIL:-owner@example.com}

# $1 name, $2 description, $3 trigger (threshold|zscore_spike), $4 operator, $5 value/sensitivity, $6 long window
policy() {
  jq -n \
    --arg name "$1" --arg desc "$2" --arg trig "$3" --arg op "$4" --arg val "$5" \
    --arg long "$6" --arg email "$ALERT_EMAIL" --arg acct "$CF_ACCOUNT_ID" '
    {
      name: $name,
      description: $desc,
      enabled: true,
      alert_type: "custom_analytics",
      mechanisms: {email: [{id: $email}]},
      filters: ({
        source: ["sql_api"],
        where: ["SELECT COUNT(*) AS value FROM events.httpRequests WHERE accountTag = \u0027" + $acct + "\u0027 AND edgeResponseStatus >= 500"],
        alert_trigger_preferences: [$trig],
        alert_trigger_preferences_short_window: ["5m"],
        alert_trigger_preferences_value: [$val]
      } + (if $trig == "threshold"
            then {alert_trigger_preferences_operator: [$op]}
            else {alert_trigger_preferences_long_window: [$long]} end))
    }'
}

names=("pos-kasir 5xx errors" "pos-kasir 5xx spike")
bodies=(
  "$(policy "${names[0]}" "More than $ALERT_5XX_COUNT HTTP 5xx in 5 minutes (Workers API)" threshold ">" "$ALERT_5XX_COUNT" "")"
  "$(policy "${names[1]}" "5xx rate spike vs 1h baseline (z-score $ALERT_SPIKE_SENSITIVITY)" zscore_spike ">" "$ALERT_SPIKE_SENSITIVITY" "1h")"
)

if [ "$apply" = 0 ]; then
  echo "dry-run: nothing sent; use --apply to write" >&2
  printf '%s\n' "${bodies[@]}"
  exit 0
fi

base="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/alerting/v3/policies"
call() { # method url [body]
  curl -sS -X "$1" "$2" -H "Authorization: Bearer $CF_API_TOKEN" -H "Content-Type: application/json" ${3:+--data "$3"}
}
check() {
  if [ "$(echo "$1" | jq -r '.success')" != "true" ]; then
    echo "$1" | jq '.errors' >&2
    exit 1
  fi
}

existing=$(call GET "$base")
check "$existing"

for i in "${!names[@]}"; do
  id=$(echo "$existing" | jq -r --arg n "${names[$i]}" '[.result[] | select(.name == $n)][0].id // empty')
  if [ -n "$id" ]; then
    resp=$(call PUT "$base/$id" "${bodies[$i]}")
    verb=updated
  else
    resp=$(call POST "$base" "${bodies[$i]}")
    verb=created
  fi
  check "$resp"
  echo "$verb: ${names[$i]}"
done
