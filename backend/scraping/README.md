# Scraping

Private Compose service (port **8002**): FutbolFantasy **scraper** + offline
**parser** and official LaLiga classification reader in one image. The API uses `SCRAPING_BASE_URL` and
`SCRAPING_SERVICE_TOKEN`; the browser never talks to this process.

## Run locally

```bash
cd backend/scraping
cp .env.example .env   # set SCRAPER_CONTACT
uv run laliga-fantasy-builder-scraping
# or: uv run uvicorn fantasy_scraping.main:create_app --factory --host 0.0.0.0 --port 8002
```

Compose (from repo root): `uv run poe up` — scraping joins `internal` and
`egress`, publishes `${SCRAPING_PUBLISH_PORT:-8002}`.

## Test and lint

```bash
uv run pytest --cov=src --cov-report=term-missing --cov-fail-under=80
uv run ruff check src tests
uv run black src tests
```

## CLIs

| Command | Purpose |
|---------|---------|
| `fantasy-scraper` | Resolve / scrape / probe (read-only; `--service-url` optional) |
| `fantasy-parse` | Parse a saved HTML file to JSON or Markdown |

```bash
uv run fantasy-scraper resolve Raphinha --season 2026-27 --json
uv run fantasy-parse page.html --url URL --slug SLUG --season 2026-27 \
  --fetched-at 2026-10-04T12:00:00+00:00 --json
```

The profile parser extracts numeric form when available, otherwise preserves
the FutbolFantasy form arrow as a categorical rating. It also scopes starter
likelihood to the lineup box containing the player's matchweek label. See the
[parser guide](../../docs/scraping/parser.md) and
[selector contract](../../docs/scraping/parser-discovery.md).

## Player name aliases

The reviewed public catalog snapshot contains **829 footballers** (25 coaches
excluded). `scraper/data/player_names.json` records their Fantasy master IDs,
published names and source URLs. The scraper derives full-name, source-slug,
team-id, team-name and generated-alias records by master player ID at startup. It contains
**826 confirmed profile routes**, plus explicit unavailable routes (`slug: null`)
for Nájera (`2970`), Albert García (`3278`), and Kinareikin (`3280`). A profile route
does not guarantee that FutbolFantasy publishes statistics for every season.

Aliases cover nicknames, given names, surnames, full names, initials before and
after surnames, and two-surname forms where those names are published. Periods,
accents and spacing are normalized. The loader validates the records and builds
the ID/name lookup index once at startup. Shared aliases retain all candidates; a
master player ID takes precedence. Missing routes are not guessed from similar
names. Stored teams are catalog snapshots; live club verification remains in
place. See the [alias maintenance guide](../../docs/scraping/player-aliases.md).

After reviewing identity changes, normalize the inventory offline:

```bash
cd backend/scraping
uv run python scripts/generate_player_aliases.py
```

Restart the scraping service after updating its bundled alias inventory.

## Environment

| Variable | Required | Notes |
|----------|----------|--------|
| `SCRAPING_SERVICE_TOKEN` | Yes (except `DEBUG`) | `X-Service-Token` for `/internal/*` |
| `SCRAPER_CONTACT` | Yes* | User-Agent contact (*or `SCRAPER_USER_AGENT`) |
| `SCRAPING_SERVICE_PORT` | No | Default `8002` |
| `SCRAPING_EXPOSE_DOCS` | No | `true` → Swagger at `/docs` (default in Compose) |
| `DEBUG` | No | `true` → same docs plus empty token allowed, `/internal/scrape/probe` |
| `SCRAPER_*` | No | Timeouts, TTLs, limits — see `.env.example` |

Root `.env.template` lists Compose URLs; service-specific vars live in
`.env.example`.

## Logging and tracing

`create_app` calls `fantasy_scraping.observability.configure`, which sets up the shared
[`fantasy_observability`](../observability/README.md) package from `LOG_LEVEL`,
`OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT` and the legacy `LOG_JSON`, plus `APP_ENV`,
`OTEL_ENABLED`, `LOG_FORMAT` and the `LOG_MAX_*` caps. `RequestContextMiddleware` accepts the
API's `X-Request-Id` and `traceparent`, so a scrape's spans join the API trace, and logs one
access line per request; `/health/live` and `/health/ready` get none. Routers are traced.
`ScraperService` entry points, the DataMB `get_player` fetch and the official standings fetch
open service spans at DEBUG. Each `ScrapingHttpClient.get` opens a client span and logs one INFO
line. The span carries the host, method, a path template such as `/jugadores/{segment}` and the
status, never the raw URL. The service token, headers and bodies are never logged. Tracing
leaves robots, rate limits, retries and the circuit breaker unchanged. `fantasy-scraper` and
`fantasy-parse` log to stderr.

The parser opens DEBUG spans (layer `parser`) only at its pipeline entry points:
`ParserService.parse` and `parse_futbolfantasy`, the club page and club news parsers, and one
span per extractor family (`extract_meta`, `extract_identity`, `extract_personal`,
`extract_position`, `extract_platforms`, `extract_injury`, `extract_availability`, `extract_form`,
`extract_start_probability`, `extract_injury_risk`, `extract_hierarchy`, `extract_bid`,
`extract_market`, `extract_season_stats`, `extract_fantasy_points`, `extract_fixtures`,
`extract_matches`, `extract_injuries`, `extract_news`). Nothing in `dom`, `normalise`, `markdown`,
`models` or the extractor helpers is traced. A player page yields about 20 spans. At the default
INFO level the parser logs no lines. Spans hold names and timings only, never page content,
player names or HTML.

## OpenAPI

Internal review only (not a public product API):

```bash
SCRAPER_CONTACT=you@example.com uv run generate-openapi
# or from repo root: uv run poe generate-scraping-openapi
```

Committed: `openapi.json`. Interactive docs when `SCRAPING_EXPOSE_DOCS=true`.

Docs: [docs/scraping/README.md](../../docs/scraping/README.md),
[parser.md](../../docs/scraping/parser.md).

## Official classification

`GET /internal/scrape/standings` requires `X-Service-Token` and returns only
validated overall rows, season and fetch time. It parses the server-rendered
`__NEXT_DATA__` script from `https://www.laliga.com/laliga-easports/clasificacion`.
The localized English route is disallowed by the published robots policy; the
canonical route is allowed. The dedicated client allows only this path and
`/robots.txt`, checks redirects, honors robots and its crawl delay, and limits
requests to one every 30 seconds. It keeps the normal content caps, challenge
checks and retry limits. Successful tables have a one-hour single-flight cache.
Malformed or incomplete tables fail explicitly. The API computes fixture totals
and form and verifies them against this classification; the scraper provides
positions and adjusted points. No player scraper allowlist is widened.

Calendar parsing preserves rival and competition image URLs (including lazy
`data-src` images), plus the header club badge URL. Match rows expose optional
`homeBadge`, `awayBadge`, `opponentBadge` and `competitionBadge`; side association
requires an explicit known home/away side. The parser never downloads badges.
See [badge sources](../../docs/frontend-club-crest-sources.md).

For names not pinned by a reviewed master-ID alias, literal sitemap name tokens
remain candidates alongside generated surname aliases. A surname shared with
another player's full name therefore requires club disambiguation instead of
silently selecting that other player. Reviewed master-ID aliases retain priority;
ambiguous or mismatched clubs still fail closed.

### Optional DataMB player percentiles

Observed profile keys may include a numeric suffix after `_stats` (for example
`J_Bellingham_Midfielder_stats1`). The optional suffix is limited to three digits;
arbitrary URLs, queries and bulk-file routes remain blocked. See the
[LaLiga 2026/27 discovery runbook](../../docs/scraping/radar-laliga-2026-27.md)
for the weekly acquisition scope and local scheduling.

`DATAMB_ENABLED` defaults to `false`. When explicitly enabled,
`GET /internal/radar/datamb` is service-token protected and downloads only
canonical HTML player profiles using an isolated polite client. It does not
fetch bulk datasets or run JavaScript. Cache is in memory (256 profiles, 12h).
See [adapter operation](../../docs/scraping/README.md#optional-datamb-radar-adapter)
and the [API mapping configuration](../../docs/api/players/README.md#role-specific-performance-radar).
