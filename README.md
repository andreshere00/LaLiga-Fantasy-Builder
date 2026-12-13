# LaLiga Fantasy Builder

**Win your LaLiga Fantasy league with better information and better timing.**
Plan your lineup, follow the market, study every player and club, and let your own
rules buy and sell for you, all in one place and with your real LaLiga Fantasy team.

**[Open the app → fantasybuilder.es](https://fantasybuilder.es)** ·
[What’s new](CHANGELOG.md) · [Run it yourself](#quick-start)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/lineup-live-dark.jpg">
  <img alt="Lineup screen: league ranking, the starting eleven on the pitch and the squad panel" src="docs/images/screenshots/lineup-live-light.jpg">
</picture>

## Why you’ll like it

- **Get a lineup in one go.** The lineup builder scores your players and proposes your best XI.
- **Never miss a deal.** Automatic rules buy, sell or raise a clause while you are away.
- **Know before you bid.** Form, starter chance, value history and injuries sit beside the price.
- **Stay in control.** Nothing changes in your Fantasy team unless you confirm it.
- **Use it your way.** English or Spanish, light or dark, on your phone or your computer.

## What you can do

### Build your best lineup

Pick your player pool (your squad, the market or rival squads), tune your preferences and
get recommended lineups, with the next matchweek’s fixtures and favourites in view. The builder
only recommends: you decide what to save.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/lineup-builder-live-dark.jpg">
  <img alt="Lineup builder: next matchweek favourites and the choice of player pool" src="docs/images/screenshots/lineup-builder-live-light.jpg">
</picture>

On the pitch you can change formation, fill empty positions with eligible replacements, see how
each player earned their points and look at your rivals’ teams.

### Master the market

See who is for sale, for how long and at what price. Bid, change or cancel a bid, buy from other
managers, pay release clauses and answer the offers you receive. You get a warning when your
balance is negative before the matchday.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/market-live-dark.jpg">
  <img alt="Market screen: listed players with form, value, time left and bids" src="docs/images/screenshots/market-live-light.jpg">
</picture>

### Put the market on autopilot

Arm a rule once and a background worker acts for you, even with the website closed:

| Rule | What it does |
| --- | --- |
| **Sell** | Lists your player and accepts an offer at your price, or some hours before their clause protection ends |
| **Buy** | Bids or pays a release clause when the value drops to your target, or when the protection ends |
| **Raise clause** | Increases your player’s release clause 15 minutes before their protection ends |

You confirm each rule before it is armed and can cancel it while it waits. Purchases never go beyond your cash.
The worker checks periodically, so a rule cannot guarantee a deal, and its permission lasts 30 days
unless you renew it.
[How rules work](docs/api/auto-market/README.md)

### Know every player

Search and filter the whole catalog, then open a profile for recent and upcoming matches, averages,
news, injury history and, where available, a seven-axis performance radar.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/players-live-dark.jpg">
  <img alt="Players catalog with search, filters and recent form" src="docs/images/screenshots/players-live-light.jpg">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/details-lamine-yamal-live-dark.jpg">
  <img alt="Player details with Fantasy indicators and performance data" src="docs/images/screenshots/details-ionut-radu-live-light.jpg">
</picture>

### Scout all 20 LaLiga clubs

Check a club’s form and next match, its best Fantasy players, the predicted XI with starter chances,
and its news and injuries.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/teams-live-dark.jpg">
  <img alt="Club performance: results, form and upcoming matches" src="docs/images/screenshots/teams-live-light.jpg">
</picture>

| Key players | Predicted lineup |
| --- | --- |
| <picture>  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/teams-players-live-dark.jpg">  <img alt="Club key players and squad table" src="docs/images/screenshots/teams-players-live-light.jpg"></picture> | <picture>  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/teams-lineup-live-dark.jpg">  <img alt="Predicted club lineup with starter chances" src="docs/images/screenshots/teams-lineup-live-light.jpg"></picture> |

### Follow your favourites

Bookmark players and find them on any device. Turn on alerts per league to learn when they reach the
market or when their release clause is about to unlock: 1, 6 or 24 hours before. Alerts wait for you in
the app’s inbox.

_Screenshots taken on 13 December 2026 with real league data. They follow your GitHub theme._

## Get started

1. Open [fantasybuilder.es](https://fantasybuilder.es) and create an account.
2. Connect your LaLiga account when the app asks you to.
3. Choose your league and build your first lineup.

Your LaLiga credentials are encrypted and never reach the app’s pages in your browser.

> LaLiga Fantasy Builder is an independent project. It is not affiliated with, endorsed by or
> sponsored by LaLiga. Official sites: [LALIGA.com](https://www.laliga.com) ·
> [LaLiga Fantasy](https://fantasy.laliga.com).

---

# For developers

| Topic | Doc |
|-------|-----|
| Architecture overview | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Service trust boundaries | [docs/architecture.md](docs/architecture.md) |
| UI behaviour | [docs/frontend.md](docs/frontend.md) |
| API routes and CLIs | [docs/api/README.md](docs/api/README.md) |
| Lineup builder, automatic rules, scouting | [builder](docs/api/lineup-builder.md) · [rules](docs/api/auto-market/README.md) · [scouting](docs/api/scouting/README.md) |
| Performance radar coverage and operation | [coverage](docs/scraping/radar-laliga-2026-27.md) · [runbook](docs/scraping/radar-operations.md) |
| Google Cloud deployment and upgrades | [infra/gcp/README.md](infra/gcp/README.md) |
| Logging and tracing | [docs/deployment/observability.md](docs/deployment/observability.md) |
| Agent and contributor rules | [AGENTS.md](AGENTS.md) |

## Quick start

Create the ignored root `.env` from `.env.template` and set its
`SMTP_PASSWORD` to a Resend sending API key. Then `poe up` creates any missing
service env files and starts identity, Postgres, Redis, LaLiga auth, API,
scraping and the frontend:

```bash
test -f .env || cp .env.template .env
uv run poe install
uv run poe up
```

- App: http://localhost:3000 — register a new account; no shared demo password.
- Verification and recovery emails arrive in each user's own inbox through Resend.
- API docs: http://localhost:8001/docs.
- Scraping health: http://localhost:8002/health/live.

<details>
<summary>Logs and tracing</summary>

Logs: every Python service prints one line per event as
`time | date | path | method | level | message | latency`. Locally nothing is
exported. `uv run poe up-otel` also starts the local OpenTelemetry collector
(profile `otel`) and sends traces and logs from auth, API, workers, radar and
scraping to it; it prints them with its `debug` exporter.

</details>

<details>
<summary>LaLiga linking and sign-in providers</summary>

LaLiga linking offers the methods enabled by the server: an approved browser
callback, optional [manual desktop pairing](docs/authentication/manual-browser-pairing.md),
or the guided macOS helper described in the [auth setup](backend/auth/README.md).
Manual pairing and helper advertising are disabled by default until their release
checks pass. The helper runs with `./scripts/connect-laliga.sh` for cloud accounts.

Configure Google/Facebook/Apple credentials in `backend/identity/.env`.
Apple needs an HTTPS domain. Production configuration, provider setup and release
checks: [identity](backend/identity/README.md) and
[release checks](docs/authentication/release-checks.md). Persistent LaLiga storage
requires `USE_MEMORY_STORE=false` and a stable vault key; identity always uses Postgres.

</details>

<details>
<summary>Run the services on the host with hot reload</summary>

**Services on the host (Vite HMR):**

```bash
docker compose up -d postgres redis
uv run poe dev-clean
```

`dev-clean` stops Compose app containers and stale project Uvicorn servers,
then starts auth (`:8000`), API (`:8001`), scraping (`:8002`), identity (`:8003`), and Vite
(`:3000`) with reload enabled, plus the scouting and auto-market workers (no listening port; the latter takes
`AUTO_MARKET_SERVICE_TOKEN` from `backend/auth/.env`, so armed rules execute locally).
It reports occupied ports owned by other processes instead of stopping them. The command creates missing service
`.env` files. Set `SCRAPER_CONTACT` in `backend/scraping/.env` to a contact
address before using the scraper against FutbolFantasy. Scraping API calls use
the shared token in `backend/scraping/.env`; the command passes it to the API
automatically. It also prepares missing local scouting settings with a shared token
and provisions the default Compose application database without replacing existing
credentials or data.

Auto-market write grants live in Auth. With `USE_MEMORY_STORE=true` (the `.env.example` default) they and
the LaLiga pairing vanish whenever Auth restarts or reloads, and the worker then marks the league
`needs_reauth`. To keep armed rules working across restarts locally, set `USE_MEMORY_STORE=false`
and a `TOKEN_VAULT_KEY_BASE64` (`openssl rand -base64 32`) in `backend/auth/.env`, then pair LaLiga
and arm the rules again.

From `frontend/` only: `bun install && bun run dev:all` (or `npm`).

</details>

Per-service notes: [identity](backend/identity/README.md), [auth](backend/auth/README.md),
[API](backend/api/README.md), [scraping](backend/scraping/README.md).

## Repository

| Path | Role |
|------|------|
| [`frontend/`](frontend/) | React UI: lineup, market, players and teams |
| [`backend/identity/`](backend/identity/) | Better Auth identity and application JWTs |
| [`backend/auth/`](backend/auth/) | LaLiga pairing and encrypted vault |
| [`backend/api/`](backend/api/) | Fantasy proxy routes and CLIs |
| [`backend/scraping/`](backend/scraping/) | FutbolFantasy scraper + parser (port 8002, private) |
| [`docs/`](docs/) | Architecture, authentication, API domain guides |
| [`docker/`](docker/) | Identity, vault and app database initialization, HTTPS ingress, OTEL collector |
| [`assets/`](assets/) | Sample Fantasy JSON trees |

## Tests

```bash
uv run poe test
```

The pre-commit hooks run only the tests affected by the staged files (modified tests, tests
that import a modified module or helper, tests that name a modified fixture or contract file),
via `scripts/affected_tests.py`. They skip the coverage gates; CI and `uv run poe test` run the
full suites. Set `PRE_COMMIT_ALL_TESTS=1` to make the hooks run everything, or use
`uv run python scripts/affected_tests.py --list <files>` to preview a selection.

Frontend only: `cd frontend && bun run test`. Hooks lint (also a pre-commit and CI step):
`cd frontend && bun run lint`.
