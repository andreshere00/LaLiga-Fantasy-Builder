# Agent instructions

Coding agents working in this repository should follow these rules. Deeper
guides live under [`docs/`](docs/README.md).

## Always-on skills

Under [`.claude/skills/`](.claude/skills): `commit` (atomic smart commits, pre-commit,
push per finished feature, no agent attribution) and `coding-conventions` (TypeScript and
Python standards) apply to every task. `ux-best-practices` applies to every change under
`frontend/src`.

## Read before changing the API

1. [Architecture](docs/architecture.md) — auth vs API, CRS, trust boundaries.
2. [Adding endpoints](docs/api/adding-endpoints.md) — availability, auth, CLI,
   docs to update.
3. [Proxy endpoint pitfalls](docs/api/proxy-endpoint-pitfalls.md) — fail closed,
   read vs write schemas.
4. [Developing authenticated endpoints](docs/authentication/developing-authenticated-endpoints.md)
   — JWT `sub`, CSRF, internal routes.
5. The feature README for the domain you touch.

## Layout

| Service | Path | Port | Owns |
|---------|------|------|------|
| Frontend | `frontend` | 3000 | Lineup UI. Proxies `/auth`, `/laliga`, and `/api` |
| Auth | `backend/auth` | 8000 | LaLiga pairing, vault, external JWT verification |
| Identity | `backend/identity` | 8003 | Better Auth providers, credentials, sessions, JWT plugin |
| API | `backend/api` | 8001 | Features; LaLiga via private bearer exchange |
| Scraping | `backend/scraping` | 8002 | Private FutbolFantasy scraper + parser on `internal` and `egress`. `/internal/scrape/*` uses `SCRAPING_SERVICE_TOKEN`. CLIs are read-only. |

```text
Browser → frontend origin
        → GET /auth/token (identity) → application JWT in memory
        → /api/... with Bearer JWT
API     → GET /internal/laliga/bearer (auth, private) → LaLiga bearer
API     → Fantasy upstream with bearer → JSON (no tokens)
```

New LaLiga features go in `backend/api`: `api/` → `services/` →
`repositories/` → `clients/laliga_fantasy.py`. Wire a new domain on
`AppContainer` (`api/deps.py`) and register the router in `main.py`.

## Domains

| Domain | Prefix | Auth | Notes |
|--------|--------|------|-------|
| Auto-market | `/auto-market` | JWT | Armed sell/buy/raise-clause rules in app storage; the worker executes them via a write grant that only a user request extends |
| Leagues | `/leagues` | JWT + bearer | Reads |
| Premium | `/leagues/{id}/premium` | JWT + bearer | Per-league entitlements from the caller's own leagues; a module is on only if `premium` and its flag are `true` (fail closed) |
| Teams | `/teams` | JWT + bearer | Lineup PUT is a full replace |
| Players | `/players` | Mixed | Catalog and market value are public; `/players/{id}/stats/*` needs JWT (scraped segments use scraping service). **`GET .../stats/detail`** aggregates segments; partial segment failure is **200** + `segment_errors` (see [Players API](docs/api/players/README.md)). |
| Calendar | `/calendar` | JWT; public upstream | No LaLiga bearer |
| Market | `/market` | JWT + bearer | Mutations medium confidence; CLI is read-only |
| Buyout | `/buyout` | JWT + bearer | Medium confidence; CLI is read-only |

`playerTeamId` is the squad-entry id. It is not interchangeable with master
`playerId`. Several upstream bodies name the field `playerId` and still expect
the squad-entry id (market listings, direct offers, shield activation).

Do not proxy a route marked **Low** confidence or hosted on
`api-fantasy.llt-services.com`. The legacy buyout increase
`PUT .../buyout/player` is not implemented; use
`POST /buyout/.../increase`.

## Security

- Authorize from the verified JWT `sub`. Never accept a caller `user_id`.
- Do not return LaLiga tokens, vault secrets, or raw upstream error bodies.
- Do not persist the LaLiga bearer in API storage or log it.
- Do not expose `/internal/*` without `X-Service-Token` on a private network.
- Write models use `extra="forbid"`. Read models use `FlexibleModel`
  (`extra="allow"`). Unexpected JSON becomes `UpstreamError` (502), not `{}`
  or `[]`.
- Encode every path segment with `repositories/paths.py` (and `path_segment`
  in CLIs).
- Fantasy writes need explicit user confirmation. Arming a rule in the auto-market
  confirmation dialog is that confirmation for the write it names (a list-only sell
  rule names listing the player again whenever the listing ends, until it ends). Only
  `fantasy-auto-market-worker`, holding an `auto_market_write` grant, may list a
  player, accept an offer, place a bid, pay a clause or increase the clause of the user's
  own player, and only for an armed rule that names that write. It must never activate
  shields, and its writes are claimed first and never retried.
- Automated CLIs, `fantasy-browser-session` and the scouting worker must not place
  bids, pay clauses, increase clauses, or activate shields. Auth must not import
  `fantasy_api`. Auth must not import `fantasy_scraping`. Scraping holds no
  LaLiga tokens. `fantasy-scraper` and `fantasy-parse` must not disable robots,
  rate limits, or place Fantasy bids.

## Logging and tracing

Follow [logging and tracing](docs/deployment/observability.md).

- New classes in the boundary layers use the Traced bases: `TracedClient` for outbound
  HTTP, `TracedRepository` for storage and Fantasy writes, `TracedService` for use cases,
  `TracedWorker` for ticks, `TracedAPIRouter` for routes. CLI entry points use `cli_command`.
- Trace only important methods: entry points, process boundaries, state changes and
  known expensive computations. Never getters, mappers, validators, helpers or parser
  internals. Keep each request, tick, job or scrape at about 10 INFO lines.
- Never record arguments, return values, tokens, `Authorization` headers, vault values or
  raw upstream bodies, in spans or in lines. Instrumentation must not change behaviour.
- After adding or removing a traced method, regenerate the service's
  `tests/tracing_manifest.json` with `fantasy_observability.inventory` and commit it.

## Python

- Python 3.14, PEP 8, black, ruff. Lines at most 100 characters.
- Type hints on public APIs. Google docstrings on public methods and classes;
  one line on private helpers.
- Pydantic for request and response models. No mutable default arguments.
- Tests: `{method_name}_{state_under_test}_{expected_behavior}`,
  Arrange-Act-Assert, sections `# ---- Mocks, fixtures & helpers ---- #`,
  `# ---- Happy path ---- #`, `# ---- Error paths ---- #`,
  `# ---- Edge cases ---- #`.
- LaLiga route tests use `httpx.MockTransport`: upstream URL and headers,
  missing JWT, `needs_reauth`, Fantasy non-2xx with no bearer in the body,
  unexpected shape and non-JSON 200 → 502, write extras and incomplete bodies
  → 422.

```bash
cd backend/api && uv run pytest --cov=src --cov-report=term-missing --cov-fail-under=80
cd backend/auth && uv run pytest
```

## After an API route or schema change

```bash
uv run poe generate-openapi
uv run poe generate-endpoint-schemas
```

Commit `backend/api/openapi.json` and `docs/api/endpoint-schemas.md`. Do not
hand-edit the schema doc. Update the feature README, the architecture domain
table when the domain is new, and the service READMEs when a CLI or
browser-session flow changes.

After a scraping route or schema change, run `uv run poe generate-scraping-openapi`
and commit `backend/scraping/openapi.json`.
