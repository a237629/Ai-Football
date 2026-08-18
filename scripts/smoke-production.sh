#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:?Set the production DOMAIN}"
APP="https://$DOMAIN"
API="https://api.$DOMAIN"
for path in / /login /matches/today /ai-analysis /ai-analysis/featured /trading-lab/combos /trading-lab/challenges /membership /profile /admin /admin/analytics; do
  body="$(mktemp)"
  code="$(curl --fail --location --silent --show-error --output "$body" --write-out '%{http_code}' "$APP$path")"
  [[ "$code" == "200" ]] || { rm -f "$body"; echo "$path returned $code" >&2; exit 1; }
  if grep -Eqi 'Hydration failed|Application error|\bNaN\b|\bundefined\b|localhost:3001|127\.0\.0\.1:3001|ALIYUN_ACCESS_KEY|JWT_SECRET|DATABASE_URL' "$body"; then rm -f "$body"; echo "Unsafe or broken content at $path" >&2; exit 1; fi
  rm -f "$body"
done
curl --fail --silent --show-error "$API/health" | grep -q '"status":"ok"'
[[ "$(curl --silent --output /dev/null --write-out '%{http_code}' "http://$DOMAIN/")" =~ ^30[1278]$ ]]
echo "Production HTTP smoke PASS for $DOMAIN (real SMS and authenticated Admin smoke remain manual)"
