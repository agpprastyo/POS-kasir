#!/usr/bin/env bash
# Create the prod 5xx alert policy (Cloudflare Notifications, custom_analytics monitor).
# Idempotent: lists existing policies; creates (POST) when the name is absent, updates (PUT) when present.
# Default is dry-run (prints body, no network). Usage: bash scripts/cf-alerts.sh [--apply]
# Env: CF_API_TOKEN (Account > Notifications > Edit), CF_ACCOUNT_ID, ALERT_EMAIL.
# Optional: ALERT_5XX_COUNT (default 5 per 5m), ALERT_HOST_SUFFIX (default empty = account-wide;
# prod uses lokakas.agprastyo.com, matched as clientRequestHttpHost LIKE '%<suffix>').
# The SQL cannot be tested offline: only Cloudflare validates it on --apply.
# ponytail: no z-score spike alert; Cloudflare rejects its value/operator (error 17501).
set -eu

ALERT_5XX_COUNT=${ALERT_5XX_COUNT:-5}
ALERT_HOST_SUFFIX=${ALERT_HOST_SUFFIX:-}

apply=0
case "${1:-}" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: bash $0 [--apply]" >&2; exit 2 ;;
esac

case "$ALERT_5XX_COUNT" in
  ''|*[!0-9]*) echo "ALERT_5XX_COUNT must be a positive integer" >&2; exit 2 ;;
esac

case "$ALERT_HOST_SUFFIX" in
  *[!A-Za-z0-9.-]*) echo "ALERT_HOST_SUFFIX may only contain letters, digits, dot, dash" >&2; exit 2 ;;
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
  --arg val "$ALERT_5XX_COUNT" --arg host "$ALERT_HOST_SUFFIX" --arg email "$ALERT_EMAIL" --arg acct "$CF_ACCOUNT_ID" '
  ($host | if . == "" then "" else " AND clientRequestHttpHost LIKE \u0027%" + . + "\u0027" end) as $hostf |
  {
    name: $name,
    description: $desc,
    enabled: true,
    alert_type: "custom_analytics",
    mechanisms: {email: [{id: $email}]},
    filters: {
      source: ["sql_api"],
      selectors: ["SELECT COUNT(*) AS value FROM events.httpRequests WHERE accountTag = \u0027" + $acct + "\u0027 AND edgeResponseStatus >= 500" + $hostf],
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

id=$(echo "$existing" | jq -r --arg n "$name" '[.result[] | select(.name == $n)][0].id // empty')

if [ -n "$id" ]; then
  check "$(call PUT "$base/$id" "$body")"
  echo "updated: $name"
else
  check "$(call POST "$base" "$body")"
  echo "created: $name"
fi
