#!/bin/bash
# Read-only drift check of the GCP project. It only lists configuration and never reads a
# secret payload. Exit status: 0 clean, 1 findings, 2 the check could not be completed.
set -euo pipefail

usage='Usage: gcp-security-check.sh [PROJECT_ID]  (or set GCP_PROJECT_ID; NAME_PREFIX optional)'
if (($# > 1)); then
  echo "$usage" >&2
  exit 2
fi
project=${1:-${GCP_PROJECT_ID:-}}
prefix=${NAME_PREFIX:-fantasybuilder}
if [[ ! "$project" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ || ! "$prefix" =~ ^[a-z][a-z0-9-]+$ ]]; then
  echo "$usage" >&2
  exit 2
fi

findings=0
finding() {
  echo "FAIL: $1"
  findings=$((findings + 1))
}
# A check that could not run must never look like a clean result.
incomplete() {
  echo "ERROR: could not $1." >&2
  exit 2
}

# Google manages <number>@cloudservices.gserviceaccount.com, which holds roles/editor in
# every project and is needed by Google's own services, so only that exact grant is skipped.
policy=$(gcloud projects get-iam-policy "$project" --format=json --quiet) ||
  incomplete 'read the project IAM policy'
grants=$(printf '%s' "$policy" | python3 -I -c '
import json, re, sys
storage_writers = ("roles/storage.admin", "roles/storage.objectAdmin", "roles/storage.objectUser")
for binding in json.load(sys.stdin).get("bindings", []):
    role = binding["role"]
    for member in binding.get("members", []):
        google_agent = re.fullmatch(r"serviceAccount:\d+@cloudservices\.gserviceaccount\.com", member)
        if role in ("roles/editor", "roles/owner"):
            if member.startswith("serviceAccount:") and not (google_agent and role == "roles/editor"):
                print(member.split(":", 1)[1], "holds", role)
        # People and groups provision; any other principal could replace the root bootstrap.
        elif role in storage_writers and not member.startswith(("user:", "group:")):
            print(member.split(":", 1)[-1], "holds", role, "and can write the bootstrap bucket")
') || incomplete 'parse the project IAM policy'

# Only enabled ingress rules open anything. A missing port list means every port.
rules=$(gcloud compute firewall-rules list --project="$project" --format=json --quiet) ||
  incomplete 'list firewall rules'
open_rules=$(printf '%s' "$rules" | python3 -I -c '
import json, sys

def covers(ports, wanted):
    if not ports:
        return True
    for entry in ports:
        low, _, high = entry.partition("-")
        if int(low) <= wanted <= int(high or low):
            return True
    return False

for rule in json.load(sys.stdin):
    if rule.get("disabled") or rule.get("direction", "INGRESS") != "INGRESS":
        continue
    if not {"0.0.0.0/0", "::/0"} & set(rule.get("sourceRanges", [])):
        continue
    exposed = [
        str(port)
        for port in (22, 3389)
        if any(
            allow["IPProtocol"].lower() in ("tcp", "6", "all") and covers(allow.get("ports"), port)
            for allow in rule.get("allowed", [])
        )
    ]
    if exposed:
        print(rule["name"], "opens tcp", ",".join(exposed), "to the internet")
') || incomplete 'parse firewall rules'

networks=$(gcloud compute networks list --project="$project" --format='value(name)' --quiet) ||
  incomplete 'list networks'

for line in "$grants" "$open_rules"; do
  while IFS= read -r message; do
    [[ -z "$message" ]] || finding "$message"
  done <<<"$line"
done
if grep -Fxq default <<<"$networks"; then
  finding 'the default network exists'
fi

secrets=$(gcloud secrets list --project="$project" --format='value(name.basename())' --quiet) ||
  incomplete 'list secrets'
checked=0
while IFS= read -r secret; do
  [[ "$secret" == "$prefix"-*-env ]] || continue
  checked=$((checked + 1))
  # stdin is the secret list, so gcloud must not consume it.
  versions=$(gcloud secrets versions list "$secret" --project="$project" \
    --filter='state:ENABLED' --format='value(name.basename())' --quiet </dev/null) ||
    incomplete "list versions of $secret"
  count=$(grep -c . <<<"$versions" || true)
  if ((count > 2)); then
    finding "secret $secret has $count enabled versions (at most 2)"
  fi
done <<<"$secrets"
# A wrong prefix would otherwise skip every secret and still report a clean project.
((checked > 0)) || incomplete "find any $prefix-*-env secret; check NAME_PREFIX"

# The VM runs this bucket's objects as root: beyond the project's own owners and editors,
# only read grants belong on it.
bucket="$project-$prefix-host"
bucket_policy=$(gcloud storage buckets get-iam-policy "gs://$bucket" --project="$project" \
  --format=json --quiet) || incomplete "read the IAM policy of bucket $bucket"
writers=$(printf '%s' "$bucket_policy" | python3 -I -c '
import json, sys
readers = ("objectViewer", "legacyObjectReader", "legacyBucketReader")
for binding in json.load(sys.stdin).get("bindings", []):
    role = binding["role"]
    if role in ["roles/storage." + name for name in readers]:
        continue
    for member in binding.get("members", []):
        if not member.startswith(("projectOwner:", "projectEditor:")):
            print(member.split(":", 1)[-1], "holds", role, "on bucket", sys.argv[1])
' "$bucket") || incomplete "parse the IAM policy of bucket $bucket"
while IFS= read -r message; do
  [[ -z "$message" ]] || finding "$message"
done <<<"$writers"

if ((findings > 0)); then
  echo "$findings finding(s) in project $project."
  exit 1
fi
echo "No findings in project $project."
