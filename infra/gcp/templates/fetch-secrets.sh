#!/bin/bash
set -euo pipefail
umask 077
# Public, Terraform-managed host configuration; directory and file are root-only.
source /etc/fantasybuilder/host.env
# The release caller owns this private candidate directory. Never write active files.
staging=${1:?Supply a private candidate configuration directory}
test -d "$staging"

for name in runtime identity auth api scraping otel; do
  gcloud secrets versions access latest \
    --project="$PROJECT_ID" --secret="$SECRET_PREFIX-$name-env" \
    --out-file="$staging/$name.env" --quiet
  chmod 0600 "$staging/$name.env"
done

# The collector's write-only service account key travels base64-encoded in otel.env. Decode it
# to a file the collector mounts. The directory stays root-only (0700); the file is world
# readable because the collector image runs as an unprivileged user.
python3 - "$staging" <<'PY'
import base64
import json
import os
import sys

staging = sys.argv[1]
values = {}
with open(os.path.join(staging, "otel.env"), encoding="utf-8") as env:
    for line in env:
        key, sep, value = line.strip().partition("=")
        if sep and not key.startswith("#"):
            values[key] = value.strip().strip("'\"")
encoded = values.get("OTEL_WRITER_KEY_BASE64", "")
try:
    key = json.loads(base64.b64decode(encoded, validate=True))
except ValueError:
    sys.exit("otel.env must set OTEL_WRITER_KEY_BASE64 to a base64 service account key.")
if not isinstance(key, dict) or key.get("type") != "service_account":
    sys.exit("OTEL_WRITER_KEY_BASE64 must decode to a service account key.")
path = os.path.join(staging, "otel-writer.json")
with open(path, "w", encoding="utf-8") as output:
    json.dump(key, output)
os.chmod(path, 0o444)
PY
