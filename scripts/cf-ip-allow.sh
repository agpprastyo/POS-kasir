#!/usr/bin/env bash
# Keep Cloudflare IP Access Rules (mode whitelist) for this machine's current egress IPs (#491): one for
# IPv4 and, if present, one for the IPv6 /64. An Allow rule skips Bot Fight Mode AND custom rules, rate
# limiting and WAF managed rules zone-wide; the smoke runner (dynamic home IP) calls this as a first CI step.
# Idempotent. Dry-run by default (no writes); --apply to change.
# Usage: scripts/cf-ip-allow.sh [--apply]
# Env: CF_ZONE_ID (required), CF_API_TOKEN (Zone > Firewall Services > Edit) or CF_API_TOKEN_FILE.
# Rules with the note and another IP or mode are deleted after the new ones exist.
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

# Egress IPs as Cloudflare sees them (cdn-cgi/trace). Dual-stack: allow v4 as ip and the v6 /64 as ip_range.
# CF_EGRESS_IP4 / CF_EGRESS_IP6 override detection (tests). Both empty = abort.
trace_ip() { curl "$1" -sS --fail --retry 2 --connect-timeout 5 --max-time 15 https://1.1.1.1/cdn-cgi/trace 2>/dev/null | sed -n 's/^ip=//p' || true; }
ip4=${CF_EGRESS_IP4-$(trace_ip -4)}
ip6=${CF_EGRESS_IP6-$(trace_ip -6)}

# v6 -> its /64 in canonical short form (a:b:c:d::/64 with trailing zero groups dropped)
v6_prefix() {
  local a=$1 h t n i out=() g
  local -a H T F
  [[ $a =~ ^[0-9a-fA-F:]+$ && $a == *:* && $a != *:::* ]] || return 1
  [[ $a != *::*::* ]] || return 1
  if [[ $a == *::* ]]; then h=${a%%::*}; t=${a#*::}; else h=$a; t=; fi
  IFS=: read -ra H <<< "$h"; IFS=: read -ra T <<< "$t"
  if [[ $a == *::* ]]; then n=$((8 - ${#H[@]} - ${#T[@]})); [ "$n" -ge 1 ] || return 1
  else n=0; [ "${#H[@]}" -eq 8 ] || return 1; fi
  F=("${H[@]}"); for ((i = 0; i < n; i++)); do F+=(0); done; F+=("${T[@]}")
  [ "${#F[@]}" -eq 8 ] || return 1
  for i in 0 1 2 3; do
    g=${F[i]}; [[ $g =~ ^[0-9a-fA-F]{1,4}$ ]] || return 1
    out+=("$(printf '%x' "0x$g")")
  done
  for ((i = 3; i >= 0; i--)); do if [ "${out[i]}" = 0 ]; then unset 'out[i]'; else break; fi; done
  (IFS=:; printf '%s::/64\n' "${out[*]}")
}

want='[]'
if [ -n "$ip4" ]; then
  [[ $ip4 =~ ^(([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])\.){3}([0-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-5])$ ]] \
    || { echo "::error::egress IPv4 looks invalid: '$ip4'" >&2; exit 1; }
  want=$(jq -c --arg v "$ip4" '. + [{t: "ip", v: $v}]' <<< "$want")
fi
if [ -n "$ip6" ]; then
  p6=$(v6_prefix "$ip6") || { echo "::error::egress IPv6 looks invalid: '$ip6'" >&2; exit 1; }
  want=$(jq -c --arg v "$p6" '. + [{t: "ip_range", v: $v}]' <<< "$want")
fi
[ "$want" != '[]' ] || { echo "::error::cannot detect egress IPv4 or IPv6 (1.1.1.1/cdn-cgi/trace)" >&2; exit 1; }
echo "Egress: IPv4=${ip4:-none} IPv6=${ip6:-none}; allow: $(jq -r 'map("\(.t) \(.v)") | join(", ")' <<< "$want")"

base=https://api.cloudflare.com/client/v4/zones/$CF_ZONE_ID/firewall/access_rules/rules
cf() {
  curl -sS --fail-with-body --retry 3 --max-time 30 -H "Content-Type: application/json" \
    --config <(printf 'header = "Authorization: Bearer %s"\n' "$token") "$@"
}

if [ -z "$token" ]; then
  echo "DRY-RUN (no token, cannot read existing rules): would ensure whitelist: $(jq -r 'map("\(.t) \(.v)") | join(", ")' <<< "$want") note '$NOTE'"
  exit 0
fi

res=$(cf -G --data-urlencode "notes=$NOTE" --data-urlencode "per_page=100" "$base")
# exact note match (API filter is substring); first rule matching each wanted target+value is kept
rules=$(jq -c --arg n "$NOTE" '[.result[] | select(.notes == $n)]' <<< "$res")
plan=$(jq -c --argjson want "$want" '
  . as $r
  | ($want | map(. as $w | {w: $w, id: ([$r[] | select(.mode == "whitelist" and .configuration.target == $w.t and .configuration.value == $w.v)][0].id // null)})) as $m
  | {keep: [$m[] | select(.id != null) | .id], create: [$m[] | select(.id == null) | .w],
     stale: [$r[] | select(.id as $i | ($m | map(.id) | index($i)) | not)]}' <<< "$rules")

while read -r id; do echo "Rule already present: $id"; done < <(jq -r '.keep[]' <<< "$plan")

while read -r w; do
  [ -n "$w" ] || continue
  if [ "$apply" = 1 ]; then
    body=$(jq -n --argjson w "$w" --arg n "$NOTE" '{mode: "whitelist", configuration: {target: $w.t, value: $w.v}, notes: $n}')
    id=$(cf -X POST -d "$body" "$base" | jq -er '.result.id')
    echo "Created rule: $id ($(jq -r '"\(.t) \(.v)"' <<< "$w"))"
  else
    echo "DRY-RUN: would create whitelist $(jq -r '"\(.t) \(.v)"' <<< "$w") note '$NOTE'"
  fi
done < <(jq -c '.create[]' <<< "$plan")

while read -r id mode t v; do
  [ -n "$id" ] || continue
  if [ "$apply" = 1 ]; then
    cf -X DELETE "$base/$id" > /dev/null
    echo "Deleted stale rule: $id ($mode $t $v)"
  else
    echo "DRY-RUN: would delete stale rule $id ($mode $t $v)"
  fi
done < <(jq -r '.stale[] | "\(.id) \(.mode) \(.configuration.target) \(.configuration.value)"' <<< "$plan")
[ "$apply" = 1 ] || echo "Dry-run only. Re-run with --apply to change Cloudflare."
