#!/bin/sh
# One-command API bench against staging (#615). Writes test data (see docs/performance.md).
# Needs CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET, E2E_ADMIN_PASSWORD in env.
for v in CF_ACCESS_CLIENT_ID CF_ACCESS_CLIENT_SECRET E2E_ADMIN_PASSWORD; do
  eval "val=\${$v:-}"
  [ -n "$val" ] || { echo "bench-staging: missing env var $v" >&2; missing=1; }
done
[ -z "${missing:-}" ] || exit 1
BENCH_URL=https://staging-api-lokakas.agprastyo.com BENCH_CLIENTS=1 BENCH_DELAY_MS=3000 BENCH_INFO_ONLY=0 exec bun scripts/bench-api.ts
