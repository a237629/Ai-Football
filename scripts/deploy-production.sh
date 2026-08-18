#!/usr/bin/env bash
set -euo pipefail

RELEASE_TAG="${1:-v0.9.0-beta}"
ROOT_DIR="${KICKLENS_ROOT:-/opt/kicklens/app}"
COMPOSE_ENV_FILE="${COMPOSE_ENV_FILE:-/opt/kicklens/env/compose.env}"
BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-/opt/kicklens/env/backend.env}"
DATABASE_MODE="${DATABASE_MODE:-docker}"
[[ "$RELEASE_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+[-A-Za-z0-9.]*$ ]] || { echo "Invalid release tag" >&2; exit 1; }
for file in "$COMPOSE_ENV_FILE" "$BACKEND_ENV_FILE"; do test -r "$file" || { echo "Missing required server environment file: $file" >&2; exit 1; }; done
cd "$ROOT_DIR"
test -z "$(git status --porcelain)" || { echo "Production checkout is dirty; aborting" >&2; exit 1; }
FREE_PERCENT="$(df -P "$ROOT_DIR" | awk 'NR==2 {gsub(/%/,"",$5); print 100-$5}')"
(( FREE_PERCENT >= 20 )) || { echo "Less than 20% disk space free; aborting" >&2; exit 1; }
git fetch --tags origin
git rev-parse --verify "refs/tags/$RELEASE_TAG" >/dev/null
git checkout --detach "$RELEASE_TAG"
export RELEASE_TAG BACKEND_ENV_FILE DATABASE_MODE
DC=(docker compose --env-file "$COMPOSE_ENV_FILE" -f docker-compose.production.yml)
"${DC[@]}" config >/dev/null
"${DC[@]}" build backend frontend
if [[ "$DATABASE_MODE" == "docker" ]]; then
  "${DC[@]}" --profile local-db up -d postgres
  for _ in {1..30}; do [[ "$("${DC[@]}" --profile local-db ps --format json postgres | grep -c 'healthy' || true)" -gt 0 ]] && break; sleep 2; done
fi
BACKUP_PATH="$(KICKLENS_ROOT="$ROOT_DIR" COMPOSE_ENV_FILE="$COMPOSE_ENV_FILE" BACKEND_ENV_FILE="$BACKEND_ENV_FILE" DATABASE_MODE="$DATABASE_MODE" "$ROOT_DIR/scripts/backup-production-db.sh")"
test -s "$BACKUP_PATH" || { echo "Backup failed; migration aborted" >&2; exit 1; }
"${DC[@]}" --profile tools run --rm backend-migrate
"${DC[@]}" up -d backend frontend
for url in http://127.0.0.1:3001/health http://127.0.0.1:3000/; do
  ok=false
  for _ in {1..30}; do curl --fail --silent --show-error "$url" >/dev/null && { ok=true; break; }; sleep 2; done
  $ok || { echo "Health check failed: $url" >&2; exit 1; }
done
"${DC[@]}" ps
echo "releaseTag=$RELEASE_TAG commitSHA=$(git rev-parse HEAD) backupPath=$BACKUP_PATH"
