#!/bin/bash
# Restart application containers that Docker reports unhealthy. Docker's restart policy acts only
# when a process exits, so a hung container would otherwise stay unhealthy until someone notices.
set -euo pipefail
unhealthy=$(docker ps --filter label=com.docker.compose.project=fantasybuilder \
  --filter health=unhealthy --format '{{.Names}}')
[[ -n "$unhealthy" ]] || exit 0
# Releases, starts, backups and radar jobs replace containers on purpose: never race them.
exec 9>/run/lock/fantasybuilder-operation.lock
flock -n 9 || exit 0
failed=0
while IFS= read -r name; do
  echo "Restarting unhealthy container $name."
  docker restart --time 30 "$name" >/dev/null || { echo "Could not restart $name." >&2; failed=1; }
done <<<"$unhealthy"
exit "$failed"
