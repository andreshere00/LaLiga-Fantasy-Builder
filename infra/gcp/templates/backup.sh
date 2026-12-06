#!/bin/bash
set -euo pipefail
umask 077
source /etc/fantasybuilder/host.env
export APP_DOMAIN
test -f /etc/fantasybuilder/enabled || exit 0
exec 9>/run/lock/fantasybuilder-operation.lock
flock -w 120 9 || exit 0
staging=$(mktemp -d /var/lib/fantasybuilder-backup.XXXXXX)
trap 'rm -rf "$staging"' EXIT
stamp=$(date -u +%Y%m%dT%H%M%S)-$(cat /proc/sys/kernel/random/uuid)
compose=(docker compose --env-file /etc/fantasybuilder/current/runtime.env -f /opt/fantasybuilder/compose.yml)

# The VM may only create objects. `gcloud storage cp` also asks to read them, and granting that
# would let this host download every backup, so call the create-only upload API directly.
# Dumps are large, so each one is a resumable upload. A dropped connection then continues from
# the bytes Cloud Storage already holds. Re-sending the create request instead would be refused
# with 412 by ifGenerationMatch=0 whenever the first attempt had already created the object.
upload() {
  local file=$1 object=$2 token headers session size offset=0 attempt code
  size=$(($(wc -c < "$file")))
  token=$(curl --fail --silent --show-error --retry 3 --retry-all-errors --max-time 30 \
    --header 'Metadata-Flavor: Google' \
    'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token' |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["access_token"])')
  # The token is passed on stdin so that it never shows in the process list. Starting a session
  # creates nothing, so retrying it is safe.
  headers=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl --config - --fail --silent --show-error --retry 3 --retry-all-errors --max-time 60 \
      --request POST --header 'Content-Type: application/json; charset=UTF-8' \
      --header 'X-Upload-Content-Type: application/octet-stream' \
      --header "X-Upload-Content-Length: $size" --data '{}' \
      --dump-header - --output /dev/null \
      "https://storage.googleapis.com/upload/storage/v1/b/$BACKUP_BUCKET/o?uploadType=resumable&ifGenerationMatch=0&name=${object//\//%2F}")
  session=$(printf '%s\n' "$headers" | awk 'tolower($1) == "location:" { sub(/\r$/, "", $2); print $2 }')
  if [ -z "$session" ]; then
    echo 'Cloud Storage returned no resumable upload session.' >&2
    return 1
  fi
  # The session address authorizes the transfer, so the transfer itself needs no token. Only a
  # stalled connection ends it, never a total time limit, so large dumps are not capped.
  for attempt in 1 2 3 4 5; do
    rm -f "$staging/response.json" "$staging/status.headers"
    code=$(tail -c +$((offset + 1)) "$file" |
      curl --silent --show-error --connect-timeout 30 --speed-limit 1024 --speed-time 120 \
        --request PUT --header 'Transfer-Encoding:' \
        --header "Content-Length: $((size - offset))" \
        --header "Content-Range: bytes $offset-$((size - 1))/$size" \
        --upload-file - --output "$staging/response.json" --write-out '%{http_code}' \
        "$session") || code=000
    case $code in
      200 | 201) break ;;
    esac
    # The reply may have been lost after Cloud Storage stored the data, so ask the session.
    sleep $((attempt * 5))
    code=$(curl --silent --show-error --connect-timeout 30 --max-time 60 --request PUT \
      --header 'Content-Length: 0' --header "Content-Range: bytes */$size" \
      --dump-header "$staging/status.headers" --output "$staging/response.json" \
      --write-out '%{http_code}' "$session") || code=000
    case $code in
      200 | 201) break ;;
      308)
        offset=$(awk 'tolower($1) == "range:" { sub(/\r$/, "", $2); n = split($2, bounds, "-"); print bounds[n] + 1 }' \
          "$staging/status.headers")
        offset=${offset:-0}
        ;;
      000 | 429 | 5??) ;;
      *)
        echo "Cloud Storage rejected the backup upload with HTTP $code." >&2
        return 1
        ;;
    esac
  done
  case $code in
    200 | 201) ;;
    *)
      echo "Backup upload of $object did not finish after $attempt attempts." >&2
      return 1
      ;;
  esac
  # The create response carries the stored checksum, so verifying needs no read access.
  python3 - "$file" "$staging/response.json" <<'PY'
import base64
import hashlib
import json
import sys

source, response = sys.argv[1:]
digest = hashlib.md5()
with open(source, "rb") as handle:
    while chunk := handle.read(1 << 20):
        digest.update(chunk)
expected = base64.b64encode(digest.digest()).decode()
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
