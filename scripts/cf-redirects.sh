#!/usr/bin/env bash
# Codify the old -> LokaKas redirects on the Cloudflare zone (#213). Idempotent: GETs the
# http_request_dynamic_redirect entrypoint, replaces only our 3 rules (matched by old host in the expression),
# PUTs the full list back; ensures a proxied AAAA 100:: record per old host so rules can run.
# Usage: scripts/cf-redirects.sh [--apply]   (dry-run by default; needs CLOUDFLARE_API_TOKEN
# and CLOUDFLARE_ZONE_ID for the live diff and for --apply)
set -eu

# old-host|new-host|status (308 keeps POST for the API)
REDIRECTS=${REDIRECTS:-"kasir.agprastyo.com|lokakas.agprastyo.com|301 app-kasir.agprastyo.com|app-lokakas.agprastyo.com|301 api-kasir.agprastyo.com|api-lokakas.agprastyo.com|308"}
API=https://api.cloudflare.com/client/v4

apply=0
case "${1:-}" in
  --apply) apply=1 ;;
  "") ;;
  *) echo "usage: $0 [--apply]" >&2; exit 2 ;;
esac

have_creds=0
[ -n "${CLOUDFLARE_API_TOKEN:-}" ] && [ -n "${CLOUDFLARE_ZONE_ID:-}" ] && have_creds=1
if [ "$apply" = 1 ] && [ "$have_creds" = 0 ]; then
  echo "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are required for --apply" >&2
  exit 2
fi

cf() { # method path [json body]
  local out
  out=$(curl -sS -X "$1" "$API$2" -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
    -H "Content-Type: application/json" ${3:+--data "$3"})
  if [ "$(echo "$out" | jq -r '.success')" != "true" ]; then
    echo "$out" | jq '.errors' >&2
    return 1
  fi
  echo "$out"
}

ours='[]'
for r in $REDIRECTS; do
  IFS='|' read -r old new code <<<"$r"
  case "$code" in 301|302|307|308) ;; *) echo "bad status in '$r'" >&2; exit 2 ;; esac
  ours=$(jq -c --arg old "$old" --arg new "$new" --argjson code "$code" '. + [{
    action: "redirect",
    description: ("redirect " + $old + " to " + $new),
    enabled: true,
    expression: ("(http.host eq \"" + $old + "\")"),
    action_parameters: {from_value: {
      status_code: $code,
      preserve_query_string: true,
      target_url: {expression: ("concat(\"https://" + $new + "\", http.request.uri.path)")}
    }}
  }]' <<<"$ours")
done

existing='[]'
if [ "$have_creds" = 1 ]; then
  # 404 means no entrypoint yet; treat as empty
  if resp=$(curl -sS "$API/zones/$CLOUDFLARE_ZONE_ID/rulesets/phases/http_request_dynamic_redirect/entrypoint" \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN") && [ "$(echo "$resp" | jq -r '.success')" = "true" ]; then
    existing=$(echo "$resp" | jq -c '.result.rules // []')
  elif [ "$(echo "$resp" | jq -r '.errors[0].code // 0')" != "10003" ]; then
    echo "$resp" | jq '.errors' >&2
    exit 1
  fi
fi

# keep foreign rules, drop id/version/last_updated/categories, then append ours
hosts=$(for r in $REDIRECTS; do echo "${r%%|*}"; done)
body=$(jq -n --argjson ex "$existing" --argjson ours "$ours" --argjson hosts "$(printf '%s\n' $hosts | jq -R . | jq -sc .)" '
  $hosts as $old
  | {rules: (($ex | map(select(.expression as $e | $old | any(. as $h | $e | contains("\"" + $h + "\"")) | not)
      | del(.id, .version, .last_updated, .categories))) + $ours)}')

if [ "$apply" = 0 ]; then
  echo "# dry-run: PUT http_request_dynamic_redirect entrypoint"
  echo "$body" | jq .
  echo "# dry-run: AAAA 100:: proxied for: $(echo $hosts)"
  exit 0
fi

resp=$(cf PUT "/zones/$CLOUDFLARE_ZONE_ID/rulesets/phases/http_request_dynamic_redirect/entrypoint" "$body")
echo "$resp" | jq -r '"ruleset id: " + .result.id'

want='{"type":"AAAA","content":"100::","proxied":true}'
for h in $hosts; do
  recs=$(cf GET "/zones/$CLOUDFLARE_ZONE_ID/dns_records?name=$h" | jq -c '.result')
  case "$(echo "$recs" | jq -r 'map(.type) | join(",")')" in
    "") cf POST "/zones/$CLOUDFLARE_ZONE_ID/dns_records" "$(jq -c --arg n "$h" '. + {name: $n}' <<<"$want")" >/dev/null
        echo "dns created: $h" ;;
    AAAA)
      if [ "$(echo "$recs" | jq -r '.[0] | .content == "100::" and .proxied')" = true ]; then
        echo "dns ok: $h"
      else
        cf PATCH "/zones/$CLOUDFLARE_ZONE_ID/dns_records/$(echo "$recs" | jq -r '.[0].id')" "$want" >/dev/null
        echo "dns fixed: $h"
      fi ;;
    *) echo "dns conflict for $h: $(echo "$recs" | jq -c 'map(.type)'); fix by hand" >&2; exit 1 ;;
  esac
done
