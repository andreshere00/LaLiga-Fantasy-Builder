#!/bin/bash
# Restart application containers that Docker reports unhealthy. Docker's restart policy acts only
# when a process exits, so a hung container would otherwise stay unhealthy until someone notices.
set -euo pipefail
state=${AUTOHEAL_STATE_DIR:-/run/fantasybuilder-autoheal}
filter=(--filter label=com.docker.compose.project=fantasybuilder --filter health=unhealthy)
[[ -n "$(docker ps "${filter[@]}" --format '{{.Names}}')" ]] || exit 0
# Releases, starts, backups and radar jobs replace containers on purpose: never race them.
exec 9>/run/lock/fantasybuilder-operation.lock
flock -n 9 || exit 0
# Ask again under the lock: a release may have replaced the containers listed above.
unhealthy=$(docker ps "${filter[@]}" --format '{{.Names}}')
mkdir -p "$state"
failed=0
frontend=0
while IFS= read -r name; do
  [[ -n "$name" ]] || continue
  # Back off so a container that stays unhealthy does not hold the lock every minute.
  last=$(cat "$state/$name" 2>/dev/null || echo 0)
  now=$(date +%s)
  (( now - last >= 300 )) || continue
  echo "$now" >"$state/$name"
  echo "Restarting unhealthy container $name."
  docker restart --time 30 "$name" >/dev/null || { echo "Could not restart $name." >&2; failed=1; }
  # nginx resolves its upstreams only at startup, so the frontend follows them.
  [[ "$name" =~ -(identity|auth|api)-[0-9]+$ ]] && frontend=1
done <<<"$unhealthy"
if (( frontend )); then
  docker restart --time 30 fantasybuilder-frontend-1 >/dev/null || failed=1
fi
exit "$failed"
