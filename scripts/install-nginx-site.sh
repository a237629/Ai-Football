#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:?Set DOMAIN, for example kicklens.example.com}"
MODE="${1:-https}"
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || { echo "Invalid DOMAIN" >&2; exit 1; }
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$MODE" == "bootstrap" ]]; then
  TEMPLATE="$ROOT_DIR/deploy/nginx/kicklens-http-bootstrap.conf.template"
else
  TEMPLATE="$ROOT_DIR/deploy/nginx/kicklens.conf.template"
  sudo test -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" || { echo "TLS certificate missing for $DOMAIN" >&2; exit 1; }
fi
TARGET="/etc/nginx/sites-available/kicklens.conf"
sed "s/__DOMAIN__/$DOMAIN/g" "$TEMPLATE" | sudo tee "$TARGET" >/dev/null
sudo ln -sfn "$TARGET" /etc/nginx/sites-enabled/kicklens.conf
sudo nginx -t
sudo systemctl reload nginx
echo "Installed KickLens Nginx site in $MODE mode for $DOMAIN"
