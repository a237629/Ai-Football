#!/usr/bin/env bash
set -euo pipefail

PREVIOUS_RELEASE_TAG="${1:?Usage: rollback-production.sh PREVIOUS_RELEASE_TAG}"
ROOT_DIR="${KICKLENS_ROOT:-/opt/kicklens/app}"
COMPOSE_ENV_FILE="${COMPOSE_ENV_FILE:-/opt/kicklens/env/compose.env}"
[[ "$PREVIOUS_RELEASE_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+[-A-Za-z0-9.]*$ ]] || { echo "Invalid release tag" >&2; exit 1; }
cd "$ROOT_DIR"
test -z "$(git status --porcelain)" || { echo "Production checkout is dirty; aborting" >&2; exit 1; }
git fetch --tags origin
git rev-parse --verify "refs/tags/$PREVIOUS_RELEASE_TAG" >/dev/null
git checkout --detach "$PREVIOUS_RELEASE_TAG"
export RELEASE_TAG="$PREVIOUS_RELEASE_TAG"
DC=(docker compose --env-file "$COMPOSE_ENV_FILE" -f docker-compose.production.yml)
"${DC[@]}" build backend frontend
"${DC[@]}" up -d backend frontend
curl --fail --retry 20 --retry-delay 3 --retry-connrefused http://127.0.0.1:3001/health >/dev/null
curl --fail --retry 20 --retry-delay 3 --retry-connrefused http://127.0.0.1:3000/ >/dev/null
echo "Application rollback complete: $PREVIOUS_RELEASE_TAG. Database migrations were not rolled back."
