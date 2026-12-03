#!/bin/bash
set -euo pipefail
umask 077
source /etc/fantasybuilder/host.env
export APP_DOMAIN
test -f /etc/fantasybuilder/enabled || exit 0
exec 9>/run/lock/fantasybuilder-operation.lock
flock -n 9 || exit 0
staging=$(mktemp -d /var/lib/fantasybuilder-backup.XXXXXX)
trap 'rm -rf "$staging"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%S)-$(cat /proc/sys/kernel/random/uuid)
compose=(docker compose --env-file /etc/fantasybuilder/current/runtime.env -f /opt/fantasybuilder/compose.yml)

# The VM may only create objects. `gcloud storage cp` also asks to read them, and granting that
# would let this host download every backup, so call the create-only upload API directly.
upload() {
  local file=$1 object=$2 token
  token=$(curl --fail --silent --show-error --max-time 30 --header 'Metadata-Flavor: Google' \
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token' |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["access_token"])')
  # The token is passed on stdin so that it never shows in the process list.
  printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl --config - --fail --silent --show-error --retry 3 --max-time 600 \
      --request POST --header 'Content-Type: application/octet-stream' \
      --upload-file "$file" --output "$staging/response.json" \
      "https://storage.googleapis.com/upload/storage/v1/b/$BACKUP_BUCKET/o?uploadType=media&ifGenerationMatch=0&name=${object//\//%2F}"
  # The create response carries the stored checksum, so verifying needs no read access.
  python3 - "$file" "$staging/response.json" <<'PY'
import base64
import hashlib
import json
import sys

source, response = sys.argv[1:]
with open(source, "rb") as handle:
    expected = base64.b64encode(hashlib.md5(handle.read()).digest()).decode()
with open(response) as handle:
    if json.load(handle).get("md5Hash") != expected:
        sys.exit("Uploaded backup checksum does not match the local file.")
PY
}

for database in fantasy_identity fantasy_auth fantasy_app; do
  "${compose[@]}" exec -T postgres pg_dump -U fantasy --format=custom "$database" > "$staging/$database.dump"
done
for database in fantasy_identity fantasy_auth fantasy_app; do
  # Unique object names: replacing an object would need delete access.
  upload "$staging/$database.dump" "postgres/$stamp/$database.dump"
done
printf '%s\n' '{"format":1,"databases":["fantasy_identity","fantasy_auth","fantasy_app"]}' > "$staging/manifest.json"
upload "$staging/manifest.json" "postgres/$stamp/manifest.json"
echo 'All PostgreSQL database backups uploaded.'
