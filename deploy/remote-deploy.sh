#!/usr/bin/env bash
# Runs on the VPS as root, after the workflow's `git pull` in
# /var/www/education/gooo.pl (.github/workflows/deploy.yml):
#   sudo bash deploy/remote-deploy.sh <image-prefix> <image-tag> <ghcr-user> <token-file>
# The registry token is read from a 0600 file, so it never shows up in a
# process list. Order: pull → dump the database (when it runs) → restart →
# wait for health → drop images older than the previous release.
set -euo pipefail

prefix="${1:?image prefix}"
tag="${2:?image tag}"
user="${3:?registry user}"
token_file="${4:?registry token file}"

cd "$(dirname "$0")"
[ -f .env ] || { echo "$(pwd)/.env is missing (see deploy/README.md, step 6)" >&2; exit 1; }
compose() { docker compose -f docker-compose.prod.yml "$@"; }
backups=/var/backups/gooo

set_env() {
    if grep -q "^$1=" .env; then
        sed -i "s|^$1=.*|$1=$2|" .env
    else
        printf '%s=%s\n' "$1" "$2" >> .env
    fi
}

docker login ghcr.io -u "$user" --password-stdin < "$token_file"
trap 'docker logout ghcr.io >/dev/null' EXIT

previous_tag="$(grep '^IMAGE_TAG=' .env | cut -d= -f2- || true)"
set_env IMAGE_PREFIX "$prefix"
set_env IMAGE_TAG "$tag"
compose pull --quiet

if [ -n "$(compose ps --status running -q postgres)" ]; then
    install -d -m 700 "$backups"
    dump="$backups/pre-deploy-$(date +%F-%H%M)-${tag:0:12}.dump"
    compose exec -T postgres pg_dump -U aj -Fc aj > "$dump"
    echo "Database dump: $dump"
fi

compose up -d --remove-orphans

# The first start seeds the dictionaries, so give migrations up to 10 minutes.
for _ in $(seq 1 120); do
    if compose exec -T backend python -c \
        "import urllib.request; urllib.request.urlopen('http://localhost:8080/api/health', timeout=3)" \
        >/dev/null 2>&1; then
        echo "Backend healthy, running $tag (previous: ${previous_tag:-none})"
        docker images --format '{{.Repository}}:{{.Tag}}' \
            | grep -E "^${prefix}/aj-(backend|matcher|web|frontend):" \
            | grep -v -E ":(${tag}|${previous_tag:-none})$" \
            | xargs -r docker rmi >/dev/null || true
        exit 0
    fi
    sleep 5
done

echo "Backend not healthy after 10 minutes. Last backend logs:" >&2
compose logs --tail 80 backend >&2
echo "Roll back: set IMAGE_TAG=${previous_tag:-<previous>} in $(pwd)/.env and run" >&2
echo "  sudo docker compose -f docker-compose.prod.yml up -d" >&2
echo "(only when the release added no migration; otherwise see the runbook in architecture.md)" >&2
exit 1
