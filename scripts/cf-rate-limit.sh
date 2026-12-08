#!/usr/bin/env bash
# Install the prod rate limit rule on the Cloudflare zone. Idempotent: PUT replaces
# the whole http_ratelimit entrypoint. Usage: scripts/cf-rate-limit.sh [--dry-run]
set -eu

RL_REQUESTS=${RL_REQUESTS:-100}
RL_PERIOD=${RL_PERIOD:-10}
RL_TIMEOUT=${RL_TIMEOUT:-10}
RL_HOSTS=${RL_HOSTS:-"api-kasir.agprastyo.com app-kasir.agprastyo.com kasir.agprastyo.com api-lokakas.agprastyo.com app-lokakas.agprastyo.com lokakas.agprastyo.com"}

dry=0
case "${1:-}" in
  --dry-run) dry=1 ;;
  "") ;;
  *) echo "usage: $0 [--dry-run]" >&2; exit 2 ;;
esac

for v in RL_REQUESTS RL_PERIOD RL_TIMEOUT; do
  case "${!v}" in
    ''|*[!0-9]*) echo "$v must be a positive integer" >&2; exit 2 ;;
  esac
done

body=$(jq -n \
  --arg hosts "$RL_HOSTS" \
  --argjson requests "$RL_REQUESTS" \
  --argjson period "$RL_PERIOD" \
  --argjson timeout "$RL_TIMEOUT" '
  {rules: [{
    action: "block",
    description: "prod abuse limit",
    expression: "(http.host in {" + ($hosts | split(" ") | map(select(length > 0) | "\"" + . + "\"") | join(" ")) + "})",
    ratelimit: {
      characteristics: ["cf.colo.id", "ip.src"],
      period: $period,
      requests_per_period: $requests,
      mitigation_timeout: $timeout
    }
  }]}')

if [ "$dry" = 1 ]; then
  echo "$body"
  exit 0
fi

: "${CLOUDFLARE_API_TOKEN:?CLOUDFLARE_API_TOKEN is required}"
: "${CLOUDFLARE_ZONE_ID:?CLOUDFLARE_ZONE_ID is required}"

resp=$(curl -sS -X PUT \
  "https://api.cloudflare.com/client/v4/zones/$CLOUDFLARE_ZONE_ID/rulesets/phases/http_ratelimit/entrypoint" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data "$body")

if [ "$(echo "$resp" | jq -r '.success')" != "true" ]; then
  echo "$resp" | jq '.errors' >&2
  exit 1
fi

echo "$resp" | jq -r '"ruleset id: " + .result.id'
echo "$resp" | jq '.result.rules'
