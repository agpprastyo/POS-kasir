#!/usr/bin/env bash
# Create the prod 5xx alert policy (Cloudflare Notifications, custom_analytics monitor).
# Idempotent: lists existing policies and skips when one with the same name exists.
# Default is dry-run (prints body, no network). Usage: bash scripts/cf-alerts.sh [--apply]
# Env: CF_API_TOKEN (Account > Notifications > Edit), CF_ACCOUNT_ID, ALERT_EMAIL.
# Optional: ALERT_5XX_COUNT (default 5 per 5m).
# ponytail: no z-score spike alert; Cloudflare rejects its value/operator (error 17501).
set -eu

ALERT_5XX_COUNT=${ALERT_5XX_COUNT:-5}

apply=0
case "${1:-}" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: bash $0 [--apply]" >&2; exit 2 ;;
esac

case "$ALERT_5XX_COUNT" in
  ''|*[!0-9]*) echo "ALERT_5XX_COUNT must be a positive integer" >&2; exit 2 ;;
esac

if [ "$apply" = 1 ]; then
  : "${CF_API_TOKEN:?CF_API_TOKEN is required}"
  : "${CF_ACCOUNT_ID:?CF_ACCOUNT_ID is required}"
  : "${ALERT_EMAIL:?ALERT_EMAIL is required}"
fi
CF_ACCOUNT_ID=${CF_ACCOUNT_ID:-ACCOUNT_ID}
ALERT_EMAIL=${ALERT_EMAIL:-owner@example.com}

name="pos-kasir 5xx errors"
body=$(jq -n \
  --arg name "$name" --arg desc "More than $ALERT_5XX_COUNT HTTP 5xx in 5 minutes (Workers API)" \
  --arg val "$ALERT_5XX_COUNT" --arg email "$ALERT_EMAIL" --arg acct "$CF_ACCOUNT_ID" '
  {
    name: $name,
    description: $desc,
    enabled: true,
    alert_type: "custom_analytics",
    mechanisms: {email: [{id: $email}]},
    filters: {
      source: ["sql_api"],
      selectors: ["SELECT COUNT(*) AS value FROM events.httpRequests WHERE accountTag = \u0027" + $acct + "\u0027 AND edgeResponseStatus >= 500"],
      alert_trigger_preferences: ["threshold"],
      alert_trigger_preferences_short_window: ["5m"],
      alert_trigger_preferences_value: [$val],
      alert_trigger_preferences_operator: [">"]
    }
  }')

if [ "$apply" = 0 ]; then
  echo "dry-run: nothing sent; use --apply to write" >&2
  printf '%s\n' "$body"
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

if [ "$(echo "$existing" | jq -r --arg n "$name" '[.result[] | select(.name == $n)] | length')" != 0 ]; then
  echo "skipped (exists): $name"
  exit 0
fi

resp=$(call POST "$base" "$body")
check "$resp"
echo "created: $name"
