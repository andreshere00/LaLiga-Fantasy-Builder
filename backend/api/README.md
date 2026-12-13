# API service

Fantasy routes for the browser app and the CLIs. Callers send an internal JWT
from auth. LaLiga bearers are fetched in private and never returned.
The request path is in [Architecture](../../docs/architecture.md).

## Local run

```bash
cd backend/api
cp .env.example .env
uv sync --all-extras
uv run uvicorn fantasy_api.main:app --reload --port 8001
```

From the repo root, with auth on the Compose network:
`docker compose --profile apps up --build` ([root README](../../README.md)).

Standalone image:

```bash
docker build --build-context observability=backend/observability \
  -t laliga-fantasy-builder-api -f backend/api/Dockerfile backend/api
docker run --rm -p 8001:8001 --env-file backend/api/.env laliga-fantasy-builder-api
```

Set `AUTH_JWKS_URL` and `AUTH_INTERNAL_BASE_URL` when not using Compose.
`LALIGA_FANTASY_ORIGIN` defaults to `https://fantasy-api.llt-services.com`.
`LALIGA_COMPETITION_ID` defaults to `1`.

## Routes

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/me` | App identity from the internal JWT |
| `GET` | `/laliga/credential-probe` | Bearer available, token redacted |
| `GET` | `/laliga/leagues-probe` | Fantasy leagues connectivity, redacted |
| `GET` | `/leagues...` | [leagues](../../docs/api/leagues/README.md) |
| `POST` | `/lineup-builder/leagues/{league_id}/build` and `/build/stream` | Read-only recommendations; JWT membership verified; JSON result or progress as JSON lines |
| `GET`/`PUT` | `/teams...` | [teams](../../docs/api/teams/README.md) |
| `GET` | `/players...` | [players](../../docs/api/players/README.md). Catalog and market value are public; league and stats routes use JWT |
| `GET` | `/calendar/...` | Matchday, fixtures, stats, optional stadium forecasts. JWT required; Fantasy read is public |
| `GET` | `/competitions/{id}/standings` | [Real LALIGA clubs](../../docs/api/standings/README.md); JWT, public fixtures + official scraper, `mode=completed` |
| `GET`/`POST`/… | `/market/...` | [market](../../docs/api/market/README.md) |
| `GET`/`POST`/`PUT` | `/buyout/...` | [buyout](../../docs/api/buyout/README.md) |

New routes: [Adding endpoints](../../docs/api/adding-endpoints.md).
Swagger: http://localhost:8001/docs. Regenerate with
`uv run poe generate-openapi` ([details](../../docs/api/openapi.md)).

Player detail stats combine Fantasy catalog and matchweek data with profile,
fixture, and match information from the private scraping service. The aggregate
`GET /players/{player_id}/stats/detail` returns successful segments alongside
sanitized `segment_errors` when an optional source fails. See the
[Players API guide](../../docs/api/players/README.md) for query filters,
fallback values, and segment behavior.

## CLI

API on port 8001; application login uses the shared frontend origin at port 3000.
Pass `--jwt` / `INTERNAL_JWT` obtained from `fantasy-browser-session --exports`.

```bash
cd backend/api
uv run fantasy-leagues --league-id 123 --week 5 --json
uv run fantasy-teams --team-id 99 --week 5
uv run fantasy-players --player-id 7 --league-id 42
uv run fantasy-calendar --week 8 --json
uv run fantasy-calendar --week 10 --weather --json
uv run fantasy-standings --season 2026 --json
uv run fantasy-market --league-id 123 --json
uv run fantasy-buyout --league-id 123 --player-team-id pt-9 --json
uv run fantasy-clubs 20 --json
```

`fantasy-leagues` also prints one read-only `Premium:` line per league with the enabled
modules (`--json` adds the full `premium` body). If that read fails for a league, the line
says `Premium: unknown` (`premium` is `null` in JSON) and the rest of the report still prints.

Signed-in analysis from auth: `uv run fantasy-browser-session leagues-analysis`.
`fantasy-market`, `fantasy-buyout` and `fantasy-clubs` are read-only.

`fantasy-calendar --weather` adds optional stadium kickoff forecasts using the
existing `OPENWEATHER_API_KEY`. Calendar/weather reads need app login only,
without LaLiga pairing or a bearer exchange. Missing credentials for the weather
provider return explicit disabled forecasts while retaining fixtures and scores.
See the [Calendar guide](../../docs/api/calendar/README.md#optional-stadium-weather)
for coverage, caching, and partial failures. Weather credentials stay server-side.

Real-club standings default to `STANDINGS_SOURCE=laliga-fixtures`: public Fantasy
calendar scores provide completed totals and last-five form; the private official
LaLiga scraper verifies completeness and supplies ranking and adjusted points.
Configure `SCRAPING_BASE_URL` and `SCRAPING_SERVICE_TOKEN`. For native development,
use `http://127.0.0.1:8002`; Compose uses `http://scraping:8002`.
Snapshots are cached for an hour. Live mode is unavailable (503). Both standings
CLIs require only app login and remain read-only. The optional `api-football`
source still requires a key with current-season access. See the feature guide.

## Logging and tracing

`create_app` calls `fantasy_api.observability.configure`, which sets up the shared
[`fantasy_observability`](../observability/README.md) package from the API settings
(`LOG_LEVEL`, `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, legacy `LOG_JSON`) and
from `APP_ENV`, `OTEL_ENABLED`, `LOG_FORMAT` and the `LOG_MAX_*` caps. Lines are pipe
separated on stdout by default. `RequestContextMiddleware` accepts or replaces
`X-Request-Id`, echoes it, and logs one access line per request with the route template,
status and latency. Health checks get no access line. Every router is a `TracedAPIRouter`,
so each route logs one completion line and opens a span, with no arguments or return
values. The auth, scouting-grant and scraping clients forward `X-Request-Id` and the W3C
trace context. The exception handlers set `error.type` on the active server span, and
mark it as an error for 5xx responses; upstream bodies are never recorded. OTLP export is
off unless `OTEL_ENABLED=true` or `APP_ENV=production`, and the lifespan flushes it on
shutdown.

Every `fantasy-*` CLI, including `fantasy-radar-sync`, wraps its `main` in
`fantasy_api.observability.cli_command`. It logs on stderr (stdout stays the command's JSON or
text output), opens one root span `cli.<command>` with one INFO completion line, and
flushes before the process exits, also on an error. Its `service.name` defaults to
`laliga-fantasy-builder-api-cli`. Export stays off locally, so a local run prints only
stderr lines. The CLIs stay read-only.

`fantasy-auto-market-worker` and `fantasy-scouting-worker` call
`fantasy_api.observability.configure_worker`. Their `service.name` defaults to
`laliga-fantasy-builder-auto-market-worker` and `laliga-fantasy-builder-scouting-worker`. Each
tick is a root span with one INFO line. Pass failures are logged by type only, never with the
exception. SIGTERM cancels the loop, then the worker flushes spans and logs. Auto-market
writes add one audit line and span each; see the
[auto-market audit trail](../../docs/api/auto-market/README.md#audit-trail).

Outbound clients are `TracedClient`s: each listed method logs one INFO completion line
and opens a CLIENT span. Their httpx clients use `http_event_hooks()`, so the span carries
the host, method, path template (`/api/v4/leagues/{id}`, no query string) and status.
Bearers, JWTs, service tokens, `Authorization` headers, ids and upstream bodies are never
recorded, and errors still map to `UpstreamError` as before.

| Client | Traced methods |
|--------|----------------|
| `LaligaFantasyClient` | `get_json`, `get_public_json`, `put_json`, `post_json`, `delete_json` |
| `AuthCredentialsClient` | `get_laliga_bearer` |
| `ScoutingAuthClient` | `create`, `create_write`, `revoke`, `redeem` |
| `ScrapingClient` | `get_json` |
| `FootballClient` | `get_rows` |
| `OpenWeatherClient` | `forecast` |
| `OpenAIExplanationProvider` | `explain` |

`tests/test_client_tracing.py` fails when this list and the code disagree.

Repositories trace only Fantasy writes and the methods that hold auto-market or scouting
state. Read pass-throughs are covered by their client span. Each repository span is a
DEBUG line and a child of its route span. The asyncpg instrumentation adds query spans
with the statement only: no parameters and no rows. The wrapper never retries or catches,
so a claimed auto-market write still runs once. `tests/test_repository_tracing.py` pins
this list.

| Repository | Traced methods |
|------------|----------------|
| `ApplicationDatabase` (and its subclasses) | `start`, `ready` |
| `AutoMarketRepository`, `ScoutingRepository` | `due` |
| `AutoMarketSession` | `claim`, `release`, `finish`, `note`, `health`, `arm`, `replace`, `resume`, `cancel`, `deactivate_if_idle`, `delete_account` |
| `ScoutingSession` | `add`, `remove`, `watch`, `observe`, `health`, `read`, `delete_account` |
| `AutoMarketWriter` | `list_player`, `accept_offer`, `place_bid`, `pay_clause`, `raise_clause` |
| `MarketRepository` | `create_bid`, `update_bid`, `cancel_bid`, `create_listing`, `create_immediate_sale`, `delete_listing`, `accept_offer`, `reject_offer`, `create_direct_offer`, `cancel_offer` |
| `BuyoutRepository` | `pay_buyout`, `increase_buyout`, `activate_shield` |
| `TeamsRepository` | `put_lineup` |

Services trace only the use cases that orchestrate several calls or write. The lineup-builder
solver and the radar pipeline trace their entry points as DEBUG `domain` spans. Spans hold
counts and outcome only: no lineup contents, player ids or amounts.
`tests/test_service_tracing.py` pins this list.

| Service or module | Traced |
|-------------------|--------|
| `AutoMarketService` | `arm`, `update`, `renew`, `cancel`, `delete_account` |
| `AutoMarketExecutor` | `evaluate` |
| `MarketService` | the ten market writes (`create_bid` … `cancel_offer`) |
| `BuyoutService` | `pay_buyout`, `increase_buyout`, `activate_shield` |
| `TeamsService` | `put_lineup` |
| `ScoutingService` | `watch`, `refresh`, `evaluate` |
| `LineupBuilderService` | `build` |
| `PlayerStatsService` / `PlayerRadarService` / `ClubsService` | `detail` / `get_radar` / `get_dossier` |
| `domain/lineup_builder` | `search_candidates`, `plan_trades` |
| `services/radar_sync` | `plan_tasks`, `fetch_tasks`, `compile_dataset` |
| `radar/eligibility`, `radar/releases` | `filter_publication`; `load_release`, `publish_release`, `rollback_release` |

## Tests

```bash
cd backend/api && uv run pytest --cov=src --cov-report=term-missing --cov-fail-under=80
```

## Read-only lineup builder

See the [lineup builder guide](../../docs/api/lineup-builder.md) for the authenticated planning POST, CLI,
browser-session flow, source restrictions and optional explanation configuration.

### Player radar datasets

`RADAR_DATASET_ROOT` points to immutable published releases. Radar GET and CLI
reads require an application JWT without LaLiga pairing and never fetch providers.
`RADAR_STORE_PATH` is retired: ingest reviewed snapshots through the operational
pipeline, validate and publish, then configure the release root. Legacy mappings
cannot be read or silently converted into approved identities.

### Radar coverage inventory

`fantasy-radar-sync inventory --season 2026-27 --work-dir /data/radar/staging`
reads the public catalog through `PlayersRepository`, without login or a LaLiga
bearer. `--catalog full-catalog.json` runs offline. Set `--minimum-count` to the
expected catalog lower bound for the first run. Subsequent runs reject removals
of over 10% unless reviewed with `--allow-large-removal`. All numeric master IDs
are retained; coaches are excluded explicitly, unknown positions need review.
The command writes an inventory, coverage entries and a JSON change/count report.
Departures remain archived; invalid input never replaces the previous inventory.
See the [current coverage runbook](../../docs/scraping/radar-laliga-2026-27.md).

### Reviewed radar identities

`fantasy-radar-sync candidates --work-dir /data/radar/staging --aliases names.json`
exports name evidence by exact Fantasy ID, without approving any external link.
`names.json` is an offline export (the existing `player_names.json` may be used);
FutbolFantasy aliases never prove a DataMB identity. The generated review queue
keeps homonyms separate and leaves provider keys empty.

`fantasy-radar-sync registry --registry registry.json` validates append-only
identity decisions. Each master ID/season has increasing versions and one latest
state (`pending_review`, `matched`, `ambiguous`, `not_found`). Matches require a
reviewer, date, observed source key, expected name, validity start and evidence.
A changed club does not rewrite identity history. Never infer provider URLs.

### Supply and role gates

`fantasy-radar-sync capture --profile-key Pedri_Midfielder_stats --season 2026-27
--output /path/to/captures/new-review.json` captures an observed profile through
the enabled private adapter and prints the semantic hash for review. Existing
paths are rejected. This operation does not approve supply or publish a radar.
See the [operations runbook](../../docs/scraping/radar-operations.md)
for capture review and production gates.

`fantasy-radar-sync audit --audits audits.json --captures captures/` verifies
reviewed permission/discovery/definition decisions and immutable seven-column
captures. Roles are approved per identity/season with exactly one stable default.
Six synthetic role tests establish contract behavior, not real supply approval.
All six roles have reviewed local captures. DataMB remains opt-in; production
activation requires the [operational gates](../../docs/scraping/radar-operations.md#pilot-and-api-cutover).

### Resumable radar publication

The operational CLI separates `plan`, `fetch`, `validate`, `publish`, `report`
and `rollback`. For plan/fetch/validate, supply `--work-dir`, `--registry`,
`--audits` and `--captures`. Each operation revalidates approvals and captured
column contracts; only `fetch` contacts the private scraping adapter. For an
authorized offline feed, use `fetch --imports snapshots.json`. Imported records
must match approved identity, role, recipe, source columns and cohort.

Checkpoints are keyed by reviewed inputs and preserve valid observations after
failures. Fresh records are skipped (default seven days); schema/identity failures
are quarantined until the review changes. Blocking/unavailable responses stop
the batch. Source timestamps are retained, including stale adapter cache hits.
`fetch` prints its counts and exits nonzero for source errors, quarantined tasks,
missing imports or stale cache fallbacks, so scheduled refresh scripts stop before
publication. Stale fallbacks count as `cached_stale`, never `success`. The weekly
command may publish retained valid data but records `partial` and exits nonzero
when any refresh is incomplete; the once-per-week attempt guard still applies.
The semantic observation ID excludes retrieval timestamps and operational flags.

`validate` writes `validated.json`; it includes every catalog footballer in its
coverage denominator and distinguishes unknown eligibility from low minutes.
`publish --validated /data/staging/validated.json --root /data/published` validates
bounded files and checksums before atomically replacing `current.json`. Releases
contain catalog, radar store, coverage, comparison index, report and manifest.
Cross-process locks exclude simultaneous writers; API storage is read-only.
`report --root ...` reads the active report; `rollback --root ... --release-id ...`
validates an existing release before promotion. Keep old releases for recovery.

### Local published reads (phase 5)

Set `RADAR_DATASET_ROOT=/data/radar/published` (API mount read-only). Leave
`RADAR_STORE_PATH` unset; the retired setting fails startup validation. The API pins
and validates one complete release for each radar request, including comparison
and coverage. `RADAR_STALE_DAYS=8`, `RADAR_MAXIMUM_DAYS=30` control active-season
freshness and are checked on reads, so a failed scheduler cannot serve indefinitely.

### Scheduling and operations (phase 7)

For the active local LaLiga 2026/27 scope, use
`bash scripts/radar-weekly-local.sh` from the repository root (`--check` is offline).
The `fantasy-radar-sync weekly` command enforces Wednesday in Europe/Madrid and
one persisted attempt per ISO week, including failures, while fetching only the
current-season club IDs from the eligibility policy. Publication now requires
La Liga observations for 2026-27 with verified minutes and active
roster membership; the policy is bound to release provenance. `discover` produces a review queue from
observed URLs without automatically approving identities. See the
[league discovery runbook](../../docs/scraping/radar-laliga-2026-27.md) for
inputs, local recurrence, results and outstanding cases.

Local and VM Compose provide an opt-in `radar-jobs` profile. Run the API-image
`radar-job` with `--rm --no-deps -T`; its data mount is writable and its reviewed
inputs are read-only. The API sees only the read-only data mount. Optional host
timers are installed by Terraform but disabled until a real-data pilot passes.
See the [ingestion, monitoring and rollback runbook](../../docs/scraping/radar-operations.md).

Bulk DataMB tasks cannot assert a verified cohort: the current private adapter
has no authoritative population revision field. Keep their cohort null; use an
authorized frozen import for verified comparisons. Source schema errors quarantine
a task; blocking/rate-limit categories are recorded safely without provider bodies.

## Favorites and background scouting

Favorites, league watches, observations and inbox alerts persist in `fantasy_app`
using the `fantasy_api` role. Configure `SCOUTING_DATABASE_URL` for the API and
worker; migrations apply under a database lock and readiness checks app storage.
Auth/API/worker need a matching, dedicated `SCOUTING_SERVICE_TOKEN` for delegated
background reads. Do not reuse `INTERNAL_SERVICE_TOKEN`.

`fantasy-scouting-worker` is a separate process from this package/image with no
HTTP port. Compose starts it after API readiness. Host development starts it via
`uv run poe dev` / `uv run poe dev-clean`; standalone use is
`uv run fantasy-scouting-worker` from this directory with the service environment
configured. Favorites still save without a running worker, but alerts cannot
advance. See [storage, existing-volume provisioning and recovery](../../docs/api/scouting/README.md#storage-and-operation)
and the [production upgrade checklist](../../infra/gcp/README.md#upgrading-an-existing-installation-for-scouting).

`fantasy-auto-market-worker` is likewise a separate, port-less process from the API image. It
executes armed auto-market rules, so without it rules stay `armed`. Compose starts it after API
readiness, host development starts it via `uv run poe dev`, and standalone use is
`uv run fantasy-auto-market-worker` with `AUTO_MARKET_SERVICE_TOKEN` (the value Auth holds),
`AUTO_MARKET_DATABASE_URL` (Compose requires it; host development falls back to
`SCOUTING_DATABASE_URL`) and `AUTH_INTERNAL_BASE_URL` set. See [automatic market rules](../../docs/api/auto-market/README.md#worker-and-deployment).

Read-only CLI: `uv run fantasy-scouting --league-id LEAGUE`.
