#!/usr/bin/env bash
set -euo pipefail
umask 077

ROOT_DIR="${KICKLENS_ROOT:-/opt/kicklens/app}"
BACKUP_DIR="${BACKUP_DIR:-/opt/kicklens/backups}"
BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-/opt/kicklens/env/backend.env}"
COMPOSE_ENV_FILE="${COMPOSE_ENV_FILE:-/opt/kicklens/env/compose.env}"
DATABASE_MODE="${DATABASE_MODE:-docker}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/db-$STAMP.sql.gz"
mkdir -p "$BACKUP_DIR"

if [[ "$DATABASE_MODE" == "docker" ]]; then
  docker compose --env-file "$COMPOSE_ENV_FILE" -f "$ROOT_DIR/docker-compose.production.yml" --profile local-db exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' | gzip -9 > "$TARGET"
elif [[ "$DATABASE_MODE" == "external" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$BACKEND_ENV_FILE"
  set +a
  pg_dump "$DATABASE_URL" --no-owner --no-privileges | gzip -9 > "$TARGET"
else
  echo "DATABASE_MODE must be docker or external" >&2
  exit 1
fi

test -s "$TARGET" || { rm -f "$TARGET"; echo "Backup is empty" >&2; exit 1; }
gzip -t "$TARGET"
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'db-*.sql.gz' -mtime "+$RETENTION_DAYS" -print -delete
echo "$TARGET"
