# Scraping (`backend/scraping`)

Private service on port **8002**: polite, cache-first downloads from
[FútbolFantasy](https://www.futbolfantasy.com), plus an offline **parser**
library in the same image. The API (or `fantasy-scraper`) calls the scraper;
browsers never receive raw HTML.

| Piece | CLI | Role |
|-------|-----|------|
| Scraper | `fantasy-scraper` | Resolve names, download pages, private HTTP |
| Parser | `fantasy-parse` | Saved HTML → JSON / Markdown (no network) |

Parser detail: [parser.md](parser.md). Selector contract (fixture + live):
[parser-discovery.md](parser-discovery.md). Committed OpenAPI (internal):
`backend/scraping/openapi.json` (regenerate with `uv run poe generate-scraping-openapi`).

Player identity coverage, name variants, collisions and regeneration:
[player-aliases.md](player-aliases.md).

Radar ingestion and publication: [operations runbook](radar-operations.md).
Current selection, coverage and weekly discovery:
[LaLiga 2026/27](radar-laliga-2026-27.md).

## Compose networking

| Network | Scraping |
|---------|----------|
| `internal` | Reachable by `api` (`SCRAPING_BASE_URL`) |
| `egress` | Outbound HTTPS to FutbolFantasy |
| `public` | **Not** joined |

The `internal` network is `internal: true` (no internet). Only scraping also
uses `egress`. Uvicorn runs **one worker** per container (in-process rate limit).

## HTTP routes

All `/internal/*` routes require `X-Service-Token` (`SCRAPING_SERVICE_TOKEN`).
Health probes are open.

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/health/live`, `/health/ready` | None | Docker / Compose health |
| `GET` | `/internal/health` | Token | Breaker, index age, cache stats |
| `GET` | `/internal/clubs/{slug}` | Token | Parsed club page: XI, fixtures, injuries |
| `GET` | `/internal/clubs/{slug}/news` | Token | Every club changelog event (about the last week) with its kind and link target |
| `GET` | `/internal/scrape/linked-data` | Token | Index counts (`refresh` query) |
| `POST` | `/internal/scrape/linked-data/refresh` | Token | Force sitemap rebuild |
| `GET` | `/internal/scrape/routes` | Token | Resolve nickname → route |
| `POST` | `/internal/scrape/players` | Token | Batch scrape (≤ 25), per-item errors |
| `POST` | `/internal/scrape/probe` | Token + `DEBUG` | CSS fragment probe (dev) |
| `POST` | `/internal/scrape/cache/invalidate` | Token | Drop cache keys |

Errors: `{ "error", "detail" }` (fixed sentences; no upstream bodies).

## Cache TTLs (defaults)

| Kind | Fresh TTL | Notes |
|------|-----------|--------|
| Player profile | 10 min | `SCRAPER_TTL_PROFILE_S` |
| Market widget | 5 min | `SCRAPER_TTL_MARKET_S` |
| Club calendar | 10 min | One page per team slug |
| Club changelog | 10 min | `ultimos-cambios`, same TTL as the club page |
| Competition page | 6 h | Current-season club comps only |
| Sitemap index | 24 h | Player + team slugs |
| Resolved route | 7 d | Negative cache on not-found |

The in-memory cache evicts the least recently used entry once it holds
`SCRAPER_CACHE_MAX_ENTRIES` entries (default 512) or `SCRAPER_CACHE_MAX_BYTES`
estimated bytes (default 128 MiB, allowed 1–384 MiB), whichever comes first, so
it stays well under the container's 512 MB limit. A sanitised player or club page
is about 175k characters but takes about 700 KB in memory, because CPython stores
a string that contains one emoji at four bytes per character; sizes are therefore
measured with `sys.getsizeof`, not `len`. A value larger than the whole budget is
not cached. `GET /internal/health` reports `cache.bytes` and `cache.max_bytes`.

Dev default: in-memory cache (`USE_MEMORY_STORE=true` in Compose). Redis URL
(`SCRAPING_REDIS_URL`, DB `/1`) is wired for a future Redis backend.

## Compliance (enforced in code)

- `robots.txt` checked before every fetch; identifiable User-Agent (`SCRAPER_CONTACT`).
- Allow-listed host and paths only (`www.futbolfantasy.com`).
- Rate limit ~50% of observed site cap; circuit breaker on blocks.
- No CAPTCHA solving, no `--ignore-robots`, no LaLiga tokens in this service.

## Observed vs assumed (2026-10-03/04)

| Item | Observed | Assumed |
|------|----------|---------|
| robots.txt | Allow all | May change |
| Rate limit headers | 30 req / 10 s | 429 behaviour not provoked |
| Profile + widget | Server-rendered HTML | Markup can drift |
| ToS / legal | Not reviewed | Owner accepted automated access for internal cache |

## CLI examples

```bash
cd backend/scraping
export SCRAPER_CONTACT=you@example.com

uv run fantasy-scraper resolve "Oyarzabal" --team "Real Sociedad" --json
uv run fantasy-scraper scrape "Raphinha" --season 2026-27 --include profile,market,club
uv run fantasy-scraper probe "Raphinha" --selector title=h1   # DEBUG=true

# Remote (token from env, not flags)
export SCRAPING_SERVICE_TOKEN=dev-scraping-token
uv run fantasy-scraper scrape Raphinha --service-url http://localhost:8002
```

## Scrape-then-parse (dev workflow)

The HTTP service stores pages in cache; locally you usually write HTML files
then parse offline.

The player profile parser reads FutbolFantasy's form arrow classes as categorical
ratings: `arrow-4` → bad, `arrow-3` → mid, `arrow-2` → good, and `arrow-1` →
very good. These ratings are returned as `profile.form.rating` without inventing
a numeric form value. Starter likelihood pairs the `Titular Jn` matchweek label
with the percentage in the same lineup box to avoid capturing an adjacent
player's value. See the [parser guide](parser.md) and
[selector contract](parser-discovery.md).

1. **Scrape** profile + market (and optional competition pages):

   ```bash
   uv run fantasy-scraper scrape "Raphinha" --season 2026-27 \
     --include profile,market --out /tmp/raphinha-scrape
   ```

2. **Parse** the LaLiga profile file (metadata flags must match the scrape):

   ```bash
   uv run fantasy-parse /tmp/raphinha-scrape/raphinha-player-laliga-26-27.html \
     --url "https://www.futbolfantasy.com/jugadores/raphinha/laliga-26-27" \
     --slug raphinha --season 2026-27 --season-slug laliga-26-27 \
     --fetched-at "2026-10-04T12:00:00+00:00" --kind player --json \
     --output /tmp/raphinha-parsed.json
   ```

3. **Market block:** `fantasy-parse` reads one file. For full `market` numbers,
   merge in Python with `ParserService().parse(profile_page, companions=[widget_page])`
   (widget HTML from the same `--include market` scrape). The player stats
   facade parses the profile and optional competition pages; it does not fetch
   the market widget or club calendar because those pages are not used by the
   player stats segments.

Run and test: [backend/scraping/README.md](../../backend/scraping/README.md).

Injury history includes `coverage`, `parsedRows` and `droppedRows`; unparsed rows
prevent complete coverage. The verified `arrow-5` form class maps to `very_bad`.

## Optional DataMB radar adapter

`GET /internal/radar/datamb?profile_key=Pedri_Midfielder_stats&season=2026-27`
requires `X-Service-Token` and explicit `DATAMB_ENABLED=true` (disabled by default).
It returns a typed seven-percentile `DataMBPlayer`, not HTML. API-side reviewed
mappings verify source identity, position and exact ordered column labels before
attaching a snapshot to a Fantasy master ID.

The adapter only reads allowed HTTPS `*_stats/` profile pages and robots.txt.
It never downloads CSV/XLSX datasets, follows redirects, evaluates JavaScript,
uses a browser to bypass blocking, or inherits FutbolFantasy's request budget.
Its separate client uses one concurrent request, burst one, an initial five-second
interval and no automatic retry; robots and the shared breaker remain enforced.
These are conservative application settings, not a provider-authorized quota.

The parser reads a bounded static JS string with explicit escapes, the single CSV
row, and the exact fifteen-column header array. Dynamic expressions, interpolation,
changed labels/schema, invalid fractions or a different season fail explicitly.
It converts the documented 0–1 fractions once to 0–100. Cache is bounded to 256
profiles for 12 hours, coalesced by the provider lock, and remains in memory;
restarts clear it. A failed refresh can return the last valid cached snapshot
for up to seven days, explicitly marked `stale`; invalid data is never cached.
Use the reviewed ingestion pipeline and immutable releases for durable data;
authorized imports are also supported. Historical ingestion and a complete
population feed are not enabled.

See [radar setup and API contract](../api/players/README.md#role-specific-performance-radar)
and [operations runbook](radar-operations.md). Enabling acquisition requires
reviewed access, observed profile URLs, identity evidence and exact metric audits.
Native DataMB reference populations remain unverified, so comparisons stay disabled.
