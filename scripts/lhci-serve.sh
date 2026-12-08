#!/bin/sh
# Usage: scripts/lhci-serve.sh <web|landing> <port>
# Serves a copy of <app>/dist without Google Fonts links, so the lab run does not depend on the network
# (a blocked/failed font request makes simulated LCP flip between runs).
set -e
app=$1
port=$2
out=.lhci-dist/$app
rm -rf "$out"
mkdir -p .lhci-dist
cp -r "$app/dist" "$out"
perl -0pi -e 's#<link[^>]*fonts\.g[^>]*>##g' "$out/index.html"
exec bun run --cwd "$app" preview --outDir "../$out" --port "$port" --strictPort
