#!/usr/bin/env bash
# Empties the database before the launch: only accounts with the ADMIN
# permission stay, plus dictionaries, settings, plans and system scenes.
#
#   bash deploy/reset-data.sh local|prod                  preview, deletes nothing
#   bash deploy/reset-data.sh local|prod --apply          dump, then delete
#   bash deploy/reset-data.sh local|prod --apply --files  also delete the photos
#                                                         from storage (no undo)
#   --keep=admin,jan   keep only these admins (usernames), not every ADMIN
set -euo pipefail

cd "$(dirname "$0")"
target="${1:-}"
apply=false
files=false
keep=
for arg in "${@:2}"; do
    case "$arg" in
        --apply) apply=true ;;
        --files) files=true ;;
        --keep=?*) keep="${arg#--keep=}" ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

case "$target" in
    local)
        compose() { docker compose -f ../docker-compose.yml "$@"; }
        backups=../backups ;;
    prod)
        compose() { docker compose --env-file ../.env -f docker-compose.prod.yml "$@"; }
        backups=/var/backups/gooo ;;
    *) sed -n '2,9p' "$(basename "$0")" >&2; exit 2 ;;
esac

run_sql() {
    compose exec -T postgres psql -X -U aj -d aj -v apply="$1" -v files="$files" \
        -v keep="$keep" -f - < reset-data.sql
}

run_sql false
if ! $apply; then
    echo "Preview only, nothing was deleted. Add --apply to delete."
    exit 0
fi

read -r -p "Type RESET $target to delete this data: " answer
[ "$answer" = "RESET $target" ] || { echo "Cancelled, nothing was deleted."; exit 1; }

mkdir -p "$backups"
chmod 700 "$backups"
dump="$backups/pre-reset-$(date +%F-%H%M%S).dump"
compose exec -T postgres pg_dump -U aj -Fc aj > "$dump"
# A readable table of contents proves that the dump is complete enough to use.
compose exec -T postgres pg_restore -l < "$dump" > /dev/null
echo "Database dump: $dump"

# Nothing may write while the tables are emptied. Restart only what ran.
running="$(compose ps --status running --services | grep -xE 'backend|matcher' || true)"
if [ -n "$running" ]; then
    # shellcheck disable=SC2086
    trap 'compose start $running' EXIT
    # shellcheck disable=SC2086
    compose stop $running
fi
run_sql true
echo "Done. The dump above holds the old data."
