#!/bin/sh
# Fails if any wrangler config still names an old prod host (kasir, app-kasir, api-kasir) (#213).
# A prod deploy would re-attach it as a custom domain and overwrite the redirect rule.
# Staging hosts (staging-*-kasir) are fine: the pattern needs a quote or slash before the host.
cd "$(dirname "$0")/.." || exit 1
if grep -nE '[/"](app-|api-)?kasir\.agprastyo\.com' api/wrangler.jsonc web/wrangler.jsonc landing/wrangler.jsonc; then
  echo "old prod host found in wrangler config; see docs/security.md (Redirects)" >&2
  exit 1
fi
echo "no old prod hosts in wrangler config"
