#!/usr/bin/env bash
# Runs on the VPS as root, after the workflow's `git pull` in
# /var/www/education/gooo.pl (.github/workflows/deploy.yml):
#   sudo bash deploy/remote-deploy.sh
# Order: build the four images one at a time while the old containers keep
# serving → dump the database (when it runs) → restart → wait for health.
# The images the running stack used are kept as :previous for a rollback.
set -euo pipefail

cd "$(dirname "$0")"
# The settings live in the repository root's .env (git-ignored).
[ -f ../.env ] || { echo "$(cd .. && pwd)/.env is missing (see deploy/README.md, step 6)" >&2; exit 1; }
compose() { docker compose --env-file ../.env -f docker-compose.prod.yml "$@"; }
services=(backend matcher web frontend)
backups=/var/backups/gooo
# Root reading a repository owned by the deploy user needs safe.directory.
revision="$(git -c safe.directory='*' rev-parse --short HEAD)"

for service in "${services[@]}"; do
    if docker image inspect "gooo-$service:latest" >/dev/null 2>&1; then
        docker tag "gooo-$service:latest" "gooo-$service:previous"
    fi
done

# One image at a time keeps the build's memory peak low on the shared VPS.
for service in "${services[@]}"; do
    echo "=== build $service ==="
    compose build "$service"
done

if [ -n "$(compose ps --status running -q postgres)" ]; then
    install -d -m 700 "$backups"
    dump="$backups/pre-deploy-$(date +%F-%H%M)-${revision}.dump"
    compose exec -T postgres pg_dump -U aj -Fc aj > "$dump"
    echo "Database dump: $dump"
fi

compose up -d --remove-orphans

# The first start seeds the dictionaries, so give migrations up to 10 minutes.
for _ in $(seq 1 120); do
    if compose exec -T backend python -c \
        "import urllib.request; urllib.request.urlopen('http://localhost:8080/api/health', timeout=3)" \
        >/dev/null 2>&1; then
        echo "Backend healthy, running ${revision}"
        docker image prune -f >/dev/null
        exit 0
    fi
    sleep 5
done

echo "Backend not healthy after 10 minutes. Last backend logs:" >&2
compose logs --tail 80 backend >&2
echo "Roll back (only when the release added no migration, otherwise see architecture.md):" >&2
echo "  for s in ${services[*]}; do docker tag gooo-\$s:previous gooo-\$s:latest; done" >&2
echo "  docker compose --env-file ../.env -f docker-compose.prod.yml up -d" >&2
exit 1
