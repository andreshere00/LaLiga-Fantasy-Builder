# Google Cloud Terraform deployment

One regular `e2-small` VM runs the application for up to four concurrent users.
The default region is `us-central1`, with Standard Network Tier IPv4 and a 30 GiB
standard persistent disk. See the root [architecture](../../ARCHITECTURE.md) and
[cost assessment](../../docs/deployment/google-cloud-cost-architecture.md).

Terraform provisions resources and installs the host runtime. Application
activation follows image upload, secret configuration, and DNS. Running `apply`
does not publish an application with development credentials.

## Resources

| Resource | Purpose |
| --- | --- |
| Custom VPC and subnet | Isolate this VM from default-network firewall rules. |
| Reserved Standard Tier IPv4 | Stable DNS destination, with the costed network tier. |
| Web and IAP firewall rules | Public TCP 80/443; TCP 22 only from `35.235.240.0/20`. |
| Shielded Debian 12 VM | OS Login, blocked project SSH keys, dedicated service account. The bootstrap adds a 2 GB `/swapfile` (`vm.swappiness=10`) so a memory spike cannot stall SSH and deployments. Every compose service has a `mem_limit`, so one that leaks is restarted alone, and a one-minute timer (`fantasybuilder-autoheal`) restarts any container Docker reports `unhealthy`.
| Separate Terraform boot-disk resource | Docker data survives VM replacement; `auto_delete=false` and `prevent_destroy=true`. |
| Private backup bucket | Regional Standard storage, daily database dumps, lifecycle expiry after 14 days plus a 7-day soft-delete recovery window. |
| Private host bootstrap bucket | Holds the startup scripts, one object per content. The VM runs the one that `startup-script-url` metadata points to as root at boot. |
| Artifact Registry Docker repository | App images, cleanup of old untagged versions, protection for the three most recent versions. Tagged releases require deliberate cleanup. |
| Six Secret Manager secret containers | Runtime, identity, auth, API, scraper and collector dotenv files; secret versions are uploaded outside Terraform. |
| OpenTelemetry Collector identity | `fantasybuilder-otel` service account with only `roles/cloudtrace.agent` and `roles/logging.logWriter`, plus the Cloud Trace and Cloud Logging APIs. See [Tracing and logs](#tracing-and-logs). |
| Optional GitHub publisher and deployer | Separate keyless identities restricted to this repository ID, `main` pushes, and the CI workflow; registry writer and VM deployment permissions. |
| Optional operator IAM | OS administrator login, Compute read access, instance-scoped IAP access, and service-account use. |
| Optional billing budget | Project usage before credits at 50%, 90%, and 100% thresholds. Alerts do not stop spending. |

Terraform also disables the project's default service accounts
(`google_project_default_service_accounts`), including the Compute Engine one. Nothing in
this module runs as them. Check that no other workload in the project does before applying.
The provider selects default accounts itself, so an App Engine default account would be
disabled too. It acts once and does not detect a later manual re-enable or role grant;
run the [security check](#security-check) for that. Destroying the resource re-enables the
accounts without restoring removed roles.

The VM service account can read only this repository, these six secrets and the
bootstrap bucket, and create objects only in the backup bucket. It cannot delete or
download backups, or change its own bootstrap. Anyone who can write to the bootstrap
bucket controls the VM, so leave write access to the provisioning identity.
No service-account keys, application secrets, secret payload data sources, or
secret-version resources are used by Terraform. The collector's key is created by hand (below)
and never enters Terraform state.
Docker's forwarding chain blocks container HTTP calls to the metadata server;
host scripts retain metadata-based credentials. A Docker systemd pre-start rule
restores this protection before containers resume after a reboot.

## 1. Authenticate and provision

Install Terraform 1.9+ and the Google Cloud CLI. Use an existing project with
billing enabled. The provisioning identity needs permissions to enable APIs,
create the listed resources, and grant their IAM permissions; creating the
optional budget additionally needs billing-account access. This is separate from
the narrowly scoped runtime identity created by the module.

```bash
gcloud auth login
gcloud auth application-default login
cd infra/gcp
cp terraform.tfvars.example terraform.tfvars
# Edit project_id and admin_members; use your actual Google account.
terraform init
terraform fmt -check -recursive
terraform validate
terraform plan -out=deployment.tfplan
terraform apply deployment.tfplan
```

The example uses `fantasybuilder.es`; it does not manage your registrar or DNS.
Both `region` and `zone` must change together for a regional move. GCP does not
offer the same free allowances in every region. The `e2-small` VM itself is paid
after promotional credits; an eligible `e2-micro` is a separate sizing choice.

Commit `.terraform.lock.hcl`. State, plan files, and real `.tfvars` are ignored.
Local state still contains infrastructure metadata and IAM information; keep it
private and backed up. For collaborative use, migrate state into a separate,
private GCS backend with restricted access and versioning. The database-backup
bucket is not intended as a Terraform-state bucket.

### Rebuilding lost state

If the local state is lost, import the existing resources instead of applying into an empty
state. Recreate `terraform.tfvars` from the live configuration, including optional features
that are already enabled (GitHub deployment, budget, radar discovery), then run
`terraform import` for each resource. Import cannot expand
`google_secret_manager_secret_iam_member.vm_reader` while the secrets it iterates over are
not yet in state. For the import only, add `import_override.tf`:

```hcl
resource "google_secret_manager_secret_iam_member" "vm_reader" {
  for_each  = local.secret_ids
  secret_id = "projects/${var.project_id}/secrets/${each.value}"
}
```

Delete that file before planning. The first plan may update labels and Terraform-only
settings that import leaves blank. Stop if it creates, replaces or destroys a resource that
already exists.

## 2. Build and upload images

### Automatic publishing and development deployment on main

The GitHub workflow has four stages: `test` → `build` → `deploy` (publish images)
→ `activate-development`. Tests and
builds run for pull requests and pushes to every branch; tag pushes do not trigger
the workflow. Image builds wait for the test job, and the frontend image build
includes TypeScript checks and the production bundle. Every application image
must build successfully before deployment. On a `push` event on `refs/heads/main`,
the build job exports the five checked Linux amd64 images as a one-day artifact.
The deploy job downloads and loads those exact images without rebuilding, then
publishes them tagged `sha-<full commit SHA>`. Publishing and activation receive
OIDC permission with separate service accounts.
PRs, other branches, and tags do not publish. A rerun of a main push can republish
that commit. Registry pushes are not atomic: a failed push can leave some images
uploaded, but the release artifact is produced only when all five succeed.

Enable the optional publisher in your ignored `terraform.tfvars`:

```bash
gh api repos/andreshere00/LaLiga-Fantasy-Builder --jq '.id | tostring'
```

```hcl
github_actions = {
  repository    = "andreshere00/LaLiga-Fantasy-Builder"
  repository_id = "REPLACE_WITH_THE_NUMERIC_ID_PRINTED_ABOVE"
}
```

Apply the reviewed Terraform plan, then run:

```bash
terraform -chdir=infra/gcp output github_actions_variables
```

Copy its values into GitHub **Settings → Secrets and variables → Actions →
Variables** (repository variables, not secrets):

| Variable | Source |
| --- | --- |
| `GCP_PROJECT_ID` | Existing GCP project ID. |
| `GCP_ARTIFACT_REGISTRY` | Regional registry path, without a scheme or trailing slash. |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Full provider resource name including the numeric GCP project number. |
| `GCP_IMAGE_PUBLISHER` | Dedicated publisher service-account email. |
| `GCP_DEPLOYER` | Separate deployment service-account email. |
| `GCP_DEPLOY_ZONE` | VM zone. |
| `GCP_DEPLOY_INSTANCE` | VM name. |
| `GCP_RUNTIME_SECRET` | Runtime dotenv secret name. |
| `DEPLOY_URL` | Public HTTPS origin, without a trailing slash. |

With a GitHub CLI credential allowed to write Actions variables, copy the exact
Terraform outputs without handling any application secrets:

```bash
terraform -chdir=infra/gcp output -json github_actions_variables > /tmp/fantasybuilder-ci-variables.json
gh variable set --repo andreshere00/LaLiga-Fantasy-Builder \
  --env-file <(python3 -c 'import json; d=json.load(open("/tmp/fantasybuilder-ci-variables.json")); print("\n".join(f"{k}={v}" for k,v in d.items()))')
rm /tmp/fantasybuilder-ci-variables.json
```

Terraform enables token-exchange APIs, creates the identity pool/provider and
publisher service account, and grants only repository-level Artifact Registry
writer access to the publisher account. The separate deployer can read, add, list
and disable (through a two-permission custom role) versions of only the runtime secret, discover Compute resources, use OS Login
with sudo on this VM, and connect through instance-scoped IAP on port 22. It can
act as the attached VM service account as required by OS Login. Consequently,
the deployment identity is trusted with host administration and can reach the
application secrets through that host; it is not an untrusted runner identity.
It has no image writer or backup-bucket IAM grant. The provider checks the
repository's numeric ID and full name, the push event, main ref, and
`.github/workflows/ci.yml` workflow ref.
Short-lived federated credentials replace service-account keys. Allow a few
minutes for IAM changes to propagate before the first run.

After merging this workflow to main, activation downloads the
`release-images-<full commit SHA>` artifact from the same run. It skips superseded
main commits, verifies SSH/sudo access, reads the runtime dotenv into a private
temporary directory, and replaces only the five image assignments. It validates
all five digests against the configured registry before uploading a new runtime
secret version. Passwords, service tokens, comments, and other configuration are
preserved byte-for-byte. Payloads are never sourced, printed or uploaded as CI
artifacts; temporary files and SSH keys are removed on exit.

The job then runs `sudo -n /usr/local/sbin/fantasybuilder-deploy` through IAP and
checks the public HTTPS page after the helper's Compose health checks. It then
disables, never destroys, the enabled versions of the runtime secret except the new
one and the one the host was running before, which it identifies by the digest of the
host's committed snapshot. Candidates left by failed runs are therefore disabled. If
the previous version cannot be identified, nothing is disabled. A pruning failure only
adds a workflow warning. To return to an earlier version, see
[Rolling back the runtime secret](#rolling-back-the-runtime-secret). The other four
secrets are not pruned automatically. SSH keys
expire after 30 minutes. The `development-deployment` concurrency group serializes
activation without cancelling a running release. Backups and host releases also
share the existing VM operation lock. Do not upload runtime configuration or run
manual deployments concurrently with CI. Missing variables, SSH/IAM failures,
invalid manifests, startup failures and HTTPS failures fail the job.

The host must already be bootstrapped, with all five configured secret payloads
and working DNS. CI does not provision infrastructure, rerun bootstrap, rotate
credentials, or roll back databases. A failure after the runtime version upload
can leave Secret Manager pointing at the failed candidate; the host's committed
snapshot remains unchanged until startup succeeds. Inspect the active snapshot
and container health before recovery. Do not simply rerun an older main workflow:
superseded runs are skipped. For a rollback, publish a revert on main or use the
manual release procedure with known tagged digests.

The release artifact remains available for seven days for manual deployment.
No release artifact is uploaded for PRs or a failed publishing run.

### Manual publishing fallback

Use immutable Linux **amd64** images for this x86 VM. This matters when building
on an Apple Silicon Mac. Run from the repository root after applying Terraform:

```bash
REGISTRY=$(terraform -chdir=infra/gcp output -raw registry)
REGISTRY_HOST=${REGISTRY%%/*}
RELEASE=$(git rev-parse --short HEAD)
gcloud auth configure-docker "$REGISTRY_HOST"

docker buildx build --platform linux/amd64 --push -t "$REGISTRY/identity:$RELEASE" backend/identity
docker buildx build --platform linux/amd64 --push --build-context observability=backend/observability -t "$REGISTRY/auth:$RELEASE" backend/auth
docker buildx build --platform linux/amd64 --push --build-context observability=backend/observability -t "$REGISTRY/api:$RELEASE" backend/api
docker buildx build --platform linux/amd64 --push --build-context observability=backend/observability -t "$REGISTRY/scraping:$RELEASE" backend/scraping
docker buildx build --platform linux/amd64 --push -t "$REGISTRY/frontend:$RELEASE" -f frontend/Dockerfile .
```

The identity used for manual publishing needs Artifact Registry writer access.
The optional `github_actions` configuration grants that access only to the
separate CI publisher. The VM retains repository reader access.

Read each uploaded image's digest from the build output or Artifact Registry.
In `runtime.env`, use `REGISTRY/service@sha256:...`, not `latest`. Keep a tag on the
active digest so cleanup of old untagged versions cannot remove it. Retain a
small set of known rollback tags and explicitly retire older tagged builds.
Automatic cleanup deletes only untagged images older than seven days, except the
three most recent versions of each image. It does not cap the number of tagged
releases or total registry storage. After confirming a digest is neither deployed
nor needed for rollback, remove its obsolete release tags so it can become
eligible for cleanup. A digest used by a running VM must remain tagged even if
it is older than the three most recent versions.

## 3. Configure application secrets

[`infra/config-schema.json`](../config-schema.json) lists every secret, the local file and
Secret Manager payload that hold it, the services that consume it and where to create or
rotate it. It contains names and locations only, never values. Update it whenever a secret
is added to an example dotenv file; `infra/gcp/tests/test_config_schema.py` enforces this.

Copy the examples to an ignored directory on your workstation:

```bash
mkdir -p tmp/gcp-secrets
chmod 700 tmp/gcp-secrets
for service in runtime identity auth api scraping otel; do
  cp "infra/gcp/examples/$service.env.example" "tmp/gcp-secrets/$service.env"
  chmod 600 "tmp/gcp-secrets/$service.env"
done
```

Fill the files using a local editor or secret manager. For a new installation,
generate each password/service token independently with `openssl rand -hex 32`.
Database passwords are interpolated into connection URLs, so use these URL-safe
hex values. Generate the vault AES key with `openssl rand -base64 32`. Provide a
stable random `BETTER_AUTH_SECRET`, real authenticated SMTP credentials, a
verified email sender, a real scraper contact, and the collector key described in
[`otel.env.example`](examples/otel.env.example). Unused social-provider keys
must be omitted entirely rather than set to empty strings.

For an existing installation, preserve the identity secret, vault key, passwords,
and data. Changing dotenv passwords does not change existing PostgreSQL roles;
changing the vault/identity encryption keys can make stored data unreadable.
Coordinate real rotations separately.

Upload all six files. The following uses the default `name_prefix`; use the
actual names from `terraform output secret_names` if you changed it:

```bash
PROJECT_ID=your-existing-project-id
for service in runtime identity auth api scraping otel; do
  gcloud secrets versions add "fantasybuilder-$service-env" \
    --project="$PROJECT_ID" --data-file="tmp/gcp-secrets/$service.env"
done
```

The uploader needs permission to add secret versions; the VM has read-only secret
access. Avoid uploading a second configuration concurrently with a release.
Disable obsolete versions after verifying a release to control the active-version
count; CI does this only for the runtime secret. An explicit deployment stages the latest payloads into a root-only release
directory and commits the local snapshot after successful startup. Reboots do not
select newer secret versions. Downloaded files are under `/etc/fantasybuilder`; they are never
written to instance metadata or command output. Terraform creates the secret
containers but never reads their values.

The public origin, issuer, internal URLs, private ports, and production storage
mode are enforced by the production Compose file. Only the matching service's
dotenv file is passed to each backend. The root runtime dotenv is used for
Compose interpolation, not injected wholesale into containers.

### Upgrading an existing installation for automatic market rules

The same API image also runs `auto-market-worker`; no sixth image, public port or
database is added. Rules are stored in the existing `fantasy_app` database (migrations
apply on start). Before activating the new images, add an independent URL-safe
`AUTO_MARKET_SERVICE_TOKEN` to the private runtime dotenv payload. It must differ from
`INTERNAL_SERVICE_TOKEN` and `SCOUTING_SERVICE_TOKEN`. Also add `AUTO_MARKET_DATABASE_URL`, the
full `fantasy_api` URL for `fantasy_app` built with the existing `APP_DB_PASSWORD`, so no
credential URL is written in the template. Compose supplies the token only to Auth and the
worker; the HTTP API never holds it. Refresh the installed Compose template through the
provisioning/bootstrap path, as an image-only CI activation does not update it.

Before rolling back to images older than the clause-protection rules, follow
[Deploying a new kind of rule](../../docs/api/auto-market/README.md#deploying-a-new-kind-of-rule).

### Upgrading an existing installation for scouting

The existing API image also runs `scouting-worker`; no sixth image, public port,
Secret Manager container, or managed database is added. PostgreSQL gains a third
logical database. A VM that runs neither worker yet needs the automatic market keys
above too, because the current Compose file requires all four. Hold merges to `main`
until step 7: CI deployment writes the same secret and activates on the same VM.

1. Retain a verified backup and recoverable identity/vault secrets. Preserve all
   existing passwords and encryption keys.
2. Add independent URL-safe `APP_DB_PASSWORD` and `SCOUTING_SERVICE_TOKEN` values to
   the private runtime dotenv payload. The latter must differ from
   `INTERNAL_SERVICE_TOKEN`. Compose supplies the same scouting token to Auth,
   API and worker and constructs `SCOUTING_DATABASE_URL` for API/worker.
3. Upload that runtime secret and run `fantasybuilder-deploy` while the old Compose file
   is still installed. Reboots use the saved local snapshot, so it must hold the new keys
   before a Compose file that requires them can reach the VM.
4. Provision `fantasy_api` and `fantasy_app` on the existing cluster using the
   [scouting SQL instructions](../../docs/api/scouting/README.md#storage-and-operation).
   The PostgreSQL entrypoint runs only on fresh volumes; never delete the volume
   to trigger initialization. The image trusts loopback connections inside the PostgreSQL
   container, so test the new password against the container's network address.
5. Review and apply any Terraform changes, then rerun the startup script to refresh the
   installed host Compose, initialization and backup templates. An image-only CI
   activation does not refresh these files, and rerunning the script does not restart
   containers. Confirm the installed backup script includes `fantasy_app` before treating
   new backups as complete.
6. Run `fantasybuilder-deploy`. From step 5 on, a reboot or a `main` deployment also starts
   the new Compose file, workers included. API applies ordered app migrations under a lock;
   Auth applies grant migrations. Each worker starts after API readiness, uses the
   API image and has no HTTP health endpoint.
7. Check API readiness, worker container status and aggregate last-success/lag
   logs. Verify saving a favorite and explicitly enabling a league watch. Run a backup,
   confirm all three dumps and `manifest.json`, and rehearse recovery with the workers
   stopped. Use synthetic events for alert validation; no real bid or clause payment is
   needed.

Once `auto-market-worker` runs, an armed rule can spend real Fantasy budget unattended.
Auth may already hold write grants from earlier attempts to arm a rule. To stop spending,
stop `fantasybuilder-auto-market-worker-1` and delete the rows in `auto_market_grants`
(database `fantasy_auth`); stopping alone lasts only until the next reboot or deployment.

The worker shares the VM's memory and CPU budget. Include polling and database
backup activity in capacity checks; this documentation does not claim the
four-user sizing has been load-tested with scouting enabled.

### Tracing and logs

How to read the lines and what to trace: [logging and tracing](../../docs/deployment/observability.md).

The Python services (auth, API, both workers, the radar job and scraping) run with
`APP_ENV=production` and send OTLP/HTTP traces and logs to `otel-collector:4318`. The
`otel-collector` container (`otel/opentelemetry-collector-contrib`, config in
[`templates/otel-collector.yaml`](templates/otel-collector.yaml)) applies `memory_limiter`,
static GCP resource attributes and `batch`, then writes traces to Cloud Trace and logs, with
their trace ids, to Cloud Logging (log name `fantasybuilder`). Docker's `json-file` logs stay
as they are.

- No port is published: only containers on the Compose `internal` and `egress` networks
  reach it. It is not on the database network.
- Nothing depends on it. If it stops, the services drop telemetry and keep serving.
- The metadata guard blocks containers from the VM identity, so the collector cannot use it.
  It authenticates with a key of `fantasybuilder-otel`, which can only write traces and log
  entries. `fantasybuilder-fetch-secrets` decodes `OTEL_WRITER_KEY_BASE64` from the
  `otel` payload into `otel-writer.json` in the private release directory. Only the
  collector mounts that file. A release fails before startup when the key is missing or is
  not a service account key.
- For the same reason resource attributes are static: `resourcedetection/gcp` would need
  the metadata server.
- It has a 96 MiB memory limit; `memory_limiter` refuses data above 72 MiB. The
  long-running services' limits sum to 1792 MiB on the 2 GB host.

Rotate the key by creating a new one, uploading a new `otel-env` version, deploying, and then
deleting the old key with `gcloud iam service-accounts keys delete`. If an organization
policy blocks key creation (`iam.disableServiceAccountKeyCreation`), keys cannot be created
in this project; leave telemetry off by setting `OTEL_ENABLED=false` in the service payloads.

Expected usage, for about four users, stays inside the free tiers (2.5 million spans
ingested and 50 GiB of logs a month; see the
[cost architecture](../../docs/deployment/google-cloud-cost-architecture.md)). To export
fewer spans, set `OTEL_TRACES_SAMPLER=parentbased_traceidratio` and
`OTEL_TRACES_SAMPLER_ARG` in a service payload.

### Upgrading an existing installation for tracing

Each step changes the live project; run it only after approval.

1. Review the plan and apply Terraform: it enables the two APIs, creates the
   `fantasybuilder-otel` account and its two roles, the `fantasybuilder-otel-env` secret
   container and a new bootstrap object.
2. Create the key and upload `otel.env` as shown in
   [`otel.env.example`](examples/otel.env.example). Delete the local key file afterwards.
3. Rerun the startup script to install the new Compose file, collector config and
   `fetch-secrets`. Before this step a release does not need the `otel` payload; from
   this step on it does.
4. Run `fantasybuilder-deploy`.
5. Open the app, then find the request's trace in Cloud Trace and its log lines (same
   trace id) in Cloud Logging. Check `docker stats` for the collector's memory.

To roll back, set `OTEL_ENABLED=false` in the service payloads and deploy, then stop the
collector (`docker compose ... stop otel-collector`). The radar job reads no payload, so its
exports stop only when the collector does; its spans are then dropped and the job carries on.

## 4. Set DNS and activate

Use `terraform -chdir=infra/gcp output dns_a_record` to create the DNS A record
at your registrar. Remove a conflicting AAAA record if it points to another host.
Preserve existing mail-related records. Start with DNS-only routing: a proxy/CDN
requires a reviewed trusted-client-IP configuration for authentication limits.

Connect using the printed `ssh_command`. Wait for host bootstrap to finish:

```bash
sudo journalctl -u google-startup-scripts.service --no-pager
sudo docker compose version
sudo /usr/local/sbin/fantasybuilder-deploy
```

If the journal shows that the script could not be downloaded on a new VM, the bucket
grant may not have propagated yet: run `sudo google_metadata_script_runner startup`.

The deployment helper stages all five secret files, validates Compose without
printing resolved values, pulls images, runs identity migrations, starts the
stack, and waits for health checks. Only then does it atomically switch
`/etc/fantasybuilder/current` to the candidate configuration. Validation and pull
failures preserve the active snapshot and never update running containers.
Auth applies its existing additive migrations
at startup. Caddy obtains HTTPS certificates once DNS and ports 80/443 are ready.
Initial database provisioning reuses `docker/postgres/identity.sh` from this repo.

Validate registration, email verification, sign-in, existing LaLiga pairing,
read-only API features, and progress streaming on the HTTPS origin. Direct social
providers need registered callbacks. LaLiga browser SSO still needs its separate
approved client and callback; see the
[capability record](../../docs/authentication/laliga-sso-capability.md).

For the macOS LaLiga helper, deploy the Auth and frontend images together. The
helper itself runs on each user's Mac through `scripts/connect-laliga.sh`; it is
not a VM service. Keep `LALIGA_HELPER_ENABLED=false` in the Auth secret until the
[helper release checks](../../docs/authentication/release-checks.md) pass for the
intended users. After verifying the deployed route and helper against the pinned
release, upload an Auth secret version with `LALIGA_HELPER_ENABLED=true` and run
`fantasybuilder-deploy` again. This advertises the guided screen; it does not
enable browser OAuth or change the native callback registration. Keep
`LALIGA_BROWSER_REDIRECT_URI` unset without an approved HTTPS callback.

The independent desktop manual flow is controlled by
`LALIGA_MANUAL_LINK_ENABLED=false` in the Auth secret. It needs no installed
helper. Keep it disabled until the
[manual pairing release gate](../../docs/authentication/release-checks.md)
passes; enable it with a new Auth secret version and roll back by clearing the
flag. No HTTPS browser callback registration is implied.
The installed background experience is not implemented and must pass the
[distribution and handoff gates](../../docs/authentication/release-checks.md#laliga-linking)
before this flag can advertise it. Deploying the cloud images alone does not
install a process on users' Macs.

On later releases, upload changed secret versions or image digests and run the
same helper. Docker Compose reloads changed containers; the helper is not a
zero-downtime deployment system. A startup/health failure can leave containers
partially updated even though the saved snapshot still points to the preceding
release; failed candidate files are retained for inspection. There is no automatic
database rollback. Stop and inspect sanitized logs before recovery or retrying.
Restore data only through the reviewed recovery
procedure, never by deleting the production volume.

### Rolling back the runtime secret

Deployments always read the `latest` version, which is the most recently added one.
Re-enabling an older version therefore changes nothing by itself: add its payload again as
a new version. From your workstation, outside any CI deployment, with the version number to
restore (use the actual secret name if you changed `name_prefix`):

```bash
(
  set -euo pipefail
  umask 077
  PROJECT_ID=your-existing-project-id
  VERSION=the-version-number
  secret=fantasybuilder-runtime-env
  payload=$(mktemp)
  trap 'rm -f "$payload"' EXIT
  gcloud secrets versions enable "$VERSION" --secret="$secret" --project="$PROJECT_ID"
  gcloud secrets versions access "$VERSION" --secret="$secret" --project="$PROJECT_ID" \
    --out-file="$payload"
  gcloud secrets versions add "$secret" --project="$PROJECT_ID" --data-file="$payload"
)
```

Then run `sudo /usr/local/sbin/fantasybuilder-deploy` on the VM. The runtime secret holds
the image digests, so this restores those images too, until the next `main` deployment.
It does not roll back databases.

### Upgrading an existing installation for the database network

PostgreSQL and Redis now live only on the internal `db` network. Identity, the identity
migration, Auth, API and both workers join it; the frontend, gateway, scraper and radar job
do not. Traffic stays unencrypted inside this single host.

The change is in the Compose template, which reaches a running VM only through the
startup script. `terraform apply` uploads the new script but executes nothing, and an
image-only CI activation keeps using the installed file. Plan a short interruption, because
PostgreSQL, Redis and their clients are recreated. Do not run this while CI is deploying.

1. Take a backup and confirm its `manifest.json` exists:

   ```bash
   sudo systemctl start fantasybuilder-backup.service
   ```

2. On your workstation, review the plan (a new bootstrap object replaces the old one and the
   VM updates in place; the VM and boot disk must never be replaced) and apply it:

   ```bash
   terraform -chdir=infra/gcp plan -out=deployment.tfplan
   ```

   ```bash
   terraform -chdir=infra/gcp apply deployment.tfplan
   ```

3. On the VM, install the new files by rerunning the startup script:

   ```bash
   sudo google_metadata_script_runner startup
   ```

4. Recreate the containers. This loads the latest secret versions and waits for health.
   The frontend restarts too, because nginx resolves its upstreams only at startup:

   ```bash
   sudo /usr/local/sbin/fantasybuilder-deploy
   ```

5. Verify. The first command lists only PostgreSQL, Redis and their long-running clients.
   The second must print only `isolated`. The third, with your domain, must succeed, which
   shows that the frontend reaches the recreated API:

   ```bash
   sudo docker network inspect fantasybuilder_db --format '{{range .Containers}}{{.Name}} {{end}}'
   ```

   ```bash
   sudo docker exec fantasybuilder-frontend-1 sh -c 'getent hosts postgres redis || echo isolated'
   ```

   ```bash
   curl --fail --silent --show-error https://fantasybuilder.es/api/health/ready
   ```

Named volumes keep the PostgreSQL and Caddy data; never add `--volumes` to a Compose
command while upgrading. To roll back, revert the commit, apply, repeat steps 3 and 4, then
run `sudo docker restart fantasybuilder-frontend-1`, since the old template does not restart it.

## Operations and recovery

The bootstrap installs root-owned systemd units and scripts. It does not clone a
repository or need GitHub credentials. The application becomes enabled only when
the deployment helper creates `/etc/fantasybuilder/enabled`; a fresh VM waits
until images, secrets, and DNS have been prepared and a first release succeeds.
Reboots use the committed local configuration and cached images with
`--pull never`; they do not need Secret Manager or the registry to be reachable.
The application still needs its normal upstream providers for provider-backed
features. Old local release directories contain secrets: retain only the active
snapshot and the rollback snapshots you need. Do not add ordinary users to the Docker group.

```bash
sudo systemctl status fantasybuilder.service
sudo systemctl status fantasybuilder-backup.timer
sudo systemctl status fantasybuilder-autoheal.timer
sudo journalctl -u fantasybuilder-autoheal.service --no-pager
sudo systemctl start fantasybuilder-backup.service
sudo journalctl -u fantasybuilder-backup.service --no-pager
sudo docker stats --no-stream
swapon --show
free -m
df -h /var/lib/docker
```

Daily backups run around 03:30 UTC with a randomized delay and catch up after
downtime. Backups and deployments share an operation lock. All three local database
dumps must succeed before uploads begin. Each backup consists of three uniquely
named `pg_dump --format=custom` objects and a `manifest.json` completion marker,
uploaded last. Only prefixes containing that marker are complete backup sets;
an interrupted upload may leave incomplete objects without a marker. The VM can only
create objects, so the script calls the Cloud Storage resumable upload API directly (never
overwriting) and compares the returned MD5 with the local file. A dropped connection
continues from the bytes the session already holds, and only a stalled transfer ends an
upload, so large dumps are neither capped nor re-created; `gcloud storage cp`
also needs read access and fails with `storage.objects.get`. Do not grant the VM read
access to the bucket. Role definitions
and vault/identity secrets are not stored with database dumps. Keep the secrets
recoverable independently and verify all three uploads regularly; this template does
not provision an external alerting service.
The three logical dumps are independent snapshots, not a cross-database atomic
recovery point. If coordinated recovery is required, pause account/vault/application writes and stop the scouting worker
for the backup or implement PostgreSQL physical backups and WAL recovery.

Rehearse recovery on a separate disposable VM: provision the three non-superuser
roles/databases with the same credentials, download a backup set whose prefix
contains `manifest.json` using
an administrator with object-read access, and restore each with `pg_restore` to
its corresponding database before starting the application and scouting worker.
The dumps are `fantasy_identity.dump`, `fantasy_auth.dump`, and `fantasy_app.dump`;
their runtime roles are `fantasy_identity`, `fantasy_vault`, and `fantasy_api`. Do not restore over
live writes. Full provider/recovery checks remain in the
[release runbook](../../docs/authentication/release-checks.md).

VM deletion protection defaults to true. The separate disk additionally has
`prevent_destroy`, secrets have deletion protection, and a non-empty backup
or bootstrap bucket cannot be force-deleted. An intentional teardown requires explicit
configuration changes after recovery has been verified. These guards preserve
billable resources too: retained disks, addresses, buckets, images, and secret
versions can keep accruing charges after a VM is stopped or removed.

Startup scripts run at boot. The bootstrap embeds every host file, so Terraform
uploads it to the private bootstrap bucket and instance metadata holds only its URL.
A later change uploads a new object named after its content and updates that URL in
place. Earlier objects are left in the bucket, so a failed apply never leaves the URL
pointing at nothing. The object content is sensitive in the plan: the `bootstrap`
output shows which host files, template or radar setting change. Apply infrastructure
changes and review the plan for replacements and that output. Applying alone runs
nothing: use a maintenance reboot or explicitly rerun the guest startup-script runner
to install updated units/configuration:

```bash
sudo google_metadata_script_runner startup
```

Any later reboot installs whatever was last applied, including a new Compose file, so
add the runtime secrets and databases a new service needs before applying. To roll
back a bootstrap change, revert it, apply and rerun the runner. Do not apply a revision
from before the bootstrap moved to Cloud Storage: it writes the inline value back, the
large metadata update that kept failing. Schedule OS/Docker updates separately. Source
images initialize only empty disks; an advancing Debian image family never refreshes a
populated database disk automatically.

### Moving an existing VM off the inline startup script

VMs provisioned earlier carry the bootstrap in the `startup-script` metadata value.
The next apply creates the bootstrap bucket and object, grants the VM read access, and
swaps that value for `startup-script-url` in an in-place change of the instance. Stop
if the plan replaces the VM or the boot disk. Before applying, save the old value; it
is the way back from this first change. The block refuses to overwrite an earlier copy
and writes nothing if the value cannot be read:

```bash
(
  set -euo pipefail
  umask 077
  PROJECT_ID=your-existing-project-id
  if [ -e startup-script.before.sh ]; then
    echo 'startup-script.before.sh already exists; keeping it.' >&2
    exit 1
  fi
  draft=$(mktemp)
  trap 'rm -f "$draft"' EXIT
  gcloud compute instances describe fantasybuilder --project="$PROJECT_ID" \
    --zone=us-central1-a --format=json |
    python3 -c 'import json,sys; print(next(i["value"] for i in json.load(sys.stdin)["metadata"]["items"] if i["key"] == "startup-script"), end="")' \
    > "$draft"
  mv "$draft" startup-script.before.sh
)
```

Updates of the large inline value repeatedly failed with `setMetadata` error code 4, a
60-second server deadline, on both a running and a stopped VM, while adding a small key
succeeded. The cause is unknown; replacing the value with a URL went through. If a failed
apply leaves the VM stopped and you start it, the old inline script runs again and
overwrites any host file edited by hand.

Do not keep both keys: Compute Engine runs `startup-script` first on each boot, which
would reinstall the old host files before the new bootstrap replaces them.

If the first bootstrap from Cloud Storage misbehaves, run the saved script on the VM to
restore the previous host files, then redeploy:

```bash
gcloud compute scp startup-script.before.sh fantasybuilder: --project=your-existing-project-id \
  --zone=us-central1-a --tunnel-through-iap
```

```bash
sudo bash startup-script.before.sh
```

```bash
sudo /usr/local/sbin/fantasybuilder-deploy
```

This lasts only until the next boot, which runs the script in the bucket again. Revert
the faulty change, keeping URL delivery, and apply before rebooting.

## Security check

[`scripts/gcp-security-check.sh`](../../scripts/gcp-security-check.sh) looks for drift that
Terraform does not correct. It only lists configuration, changes nothing and never reads a
secret payload:

```bash
scripts/gcp-security-check.sh your-existing-project-id
```

Set `NAME_PREFIX` if you changed `name_prefix`. It exits 1 when:

- a service account holds `roles/editor` or `roles/owner` on the project. The one exception
  is `roles/editor` on Google's own `<number>@cloudservices.gserviceaccount.com` agent;
- an enabled ingress firewall rule opens TCP 22 or 3389 to `0.0.0.0/0` or `::/0`;
- a network named `default` exists;
- a `<prefix>-*-env` secret has more than two enabled versions. CI prunes only the runtime
  secret, so disable old versions of the other four by hand after verifying a release;
- a service account or public principal holds `roles/storage.admin`,
  `roles/storage.objectAdmin` or `roles/storage.objectUser` on the project;
- the `<project>-<prefix>-host` bootstrap bucket grants anything but read roles to anyone
  other than the project's owners and editors.

It exits 2 when a listing fails or no secret matches the prefix, so missing permissions or a
wrong `NAME_PREFIX` never look like a clean project. That includes a project whose bootstrap
bucket has not been applied yet. The caller needs to read the project IAM policy, firewall
rules, networks, secrets, secret versions and the bootstrap bucket's IAM policy. The CI
deployer cannot; run it as an operator. Grants inherited by a group or from a folder or
organization, custom roles on the project, grants on other single resources and firewall
policies are not inspected.

## Validate without deploying

```bash
terraform -chdir=infra/gcp fmt -check -recursive
terraform -chdir=infra/gcp init -backend=false
terraform -chdir=infra/gcp validate
terraform -chdir=infra/gcp test
python3 -m unittest discover -s infra/gcp/tests -p 'test_*.py' -v
bash -n infra/gcp/templates/fetch-secrets.sh
bash -n infra/gcp/templates/release.sh
bash -n infra/gcp/templates/start.sh
bash -n infra/gcp/templates/backup.sh
bash -n infra/gcp/templates/deploy.sh
bash -n scripts/deploy-images.sh
bash -n scripts/gcp-security-check.sh
```

Terraform tests use a mocked Google provider and create no GCP resources. Runtime
tests fake cloud commands; the Compose contract test needs the Docker CLI but no
daemon. A real authenticated `terraform plan`, provisioning rehearsal, HTTPS
validation, load test, and restore exercise are still required on your project.

Provider and platform references:
[Compute instance](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/compute_instance),
[IAP SSH](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding),
[Secret Manager](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/secret_manager_secret),
[backup bucket](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/storage_bucket),
[Artifact Registry](https://registry.terraform.io/providers/hashicorp/google/latest/docs/resources/artifact_registry_repository),
[Terraform provider mocks](https://developer.hashicorp.com/terraform/language/tests/mocking).

### Optional player radar jobs

The `radar-jobs` Compose profile uses a disposable API-image container. API mounts
`RADAR_DATA_DIR` read-only; the job has write access to that data and read-only
access to `RADAR_REVIEW_DIR`. No auth database, LaLiga bearer or additional paid
provider credentials are passed to this job.

Terraform owns the weekly discovery schedule on the existing VM: Wednesday
07:10 Europe/Madrid (up to ten minutes of jitter). No LLM task or additional
Cloud Scheduler service is required. `radar_discovery_enabled` defaults to true;
provision durable data, a seeded 2026/27 catalog and reviewed registry/audits/captures
before deployment. Set it to false to opt out on an unprepared installation. Terraform generates `radar.env`, installs the
20-club eligibility and observed-candidate manifests, and enables/disables the
refresh timer during bootstrap. The legacy daily inventory timer is disabled.
`radar_refresh_cadence` (default `"weekly"`) can be set to `"daily"` to refresh every day at
07:10 Europe/Madrid instead; see
[switching between weekly and daily](../../docs/scraping/radar-operations.md#switching-between-weekly-and-daily)
before enabling it.

The refresh service runs the guarded `weekly` CLI, including catalog refresh,
discovery accounting, approved-profile acquisition, validation and publication.
Unknown candidates still require identity review. The API reads the resulting
release locally. Missed runs are skipped rather than downloaded on another day;
failed attempts consume the weekly slot. See the
[runbook](../../docs/scraping/radar-operations.md) for setup and monitoring.
Updating the bootstrap with Terraform does not immediately rerun it on an
existing host; follow the documented bootstrap/deployment procedure before
expecting the timer state to change. Source activation (`DATAMB_ENABLED=true` in
the scraping service), application deployment and Terraform apply are separate
operations. No live deployment is performed by editing these files.
