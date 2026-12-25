#!/bin/sh
# Run: sh routes.check.sh (from landing/, after build). Fails unless every footer/legal route has its own file in dist (Workers assets 404-page mode) and 404.html exists.
for f in index en privacy terms en/privacy en/terms 404; do
  [ -f "dist/$f.html" ] || { echo "dist/$f.html missing" >&2; exit 1; }
done
for p in privacy terms; do
  grep -q "<title>.*LokaKas" "dist/$p.html" && grep -q "https://lokakas.id/$p\"" "dist/$p.html" &&
    grep -q "https://lokakas.id/en/$p\"" "dist/en/$p.html" || { echo "bad head in $p.html" >&2; exit 1; }
done
grep -q '"404-page"' wrangler.jsonc && ! grep -q single-page-application wrangler.jsonc || { echo 'wrangler.jsonc must use 404-page' >&2; exit 1; }
echo "routes ok"
