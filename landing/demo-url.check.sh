#!/bin/sh
# Run: sh demo-url.check.sh (from landing/). Fails unless DEMO_URL comes from VITE_DEMO_URL with the prod default (#193).
tr -d '\n\t' < src/App.tsx | grep -q 'const DEMO_URL = *import.meta.env.VITE_DEMO_URL || "https://app-lokakas.agprastyo.com";' ||
  { echo 'DEMO_URL must be import.meta.env.VITE_DEMO_URL || prod URL' >&2; exit 1; }
echo "demo url ok"
