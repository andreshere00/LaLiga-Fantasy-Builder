# Changelog

Notable changes to LaLiga Fantasy Builder are recorded here. Version 0.1.0
summarizes the application through 27 October 2026; it is the first changelog
entry, not a claim that every optional provider or deployment gate is complete.

## [Unreleased]

## [0.9.1] - 2026-12-14

### Premium

- A failed entitlements request no longer drops an unsaved captain pick or shows the "league no longer
  offers the captain" notice, and a captain who left the starting XI no longer reappears from the server
  lineup when the captain module is off.
- An unsaved captain pick is dropped, with a notice, when the league admin switches the captain module
  off. The lineup builder now reads the formations entitlement through the same hook as the lineup board.

## [0.9.0] - 2026-12-14

### Premium

- New `GET /leagues/{league_id}/premium` returns which LaLiga Fantasy Premium modules the caller
  may use in one of their leagues (formations, captain, bench, coach, loans, Ideal XI), the
  formations they may field, and the loan and Ideal XI settings Fantasy reports. A module counts
  as available only when the league is Premium and its flag is `true`; anything missing is off.
  Entitlements are read fresh on every call, since the league admin can switch modules at any time.
- `PUT /teams/{team_id}/lineup` now refuses, with 422 `premium_feature_unavailable` and no write
  to Fantasy, a lineup that sets a captain, bench or coach, or uses a premium formation, when the
  team's league does not offer that module. Lineups without premium fields are unchanged.
- `fantasy-leagues` prints a read-only `Premium:` line per league with its enabled modules.
- The lineup board and the lineup builder offer premium formations only when the league is
  Premium and its formations module is on, the same rule the API enforces.
- Saving a lineup sends the captain only when the league offers the captain module, so a
  captain read back from Fantasy no longer blocks every save in leagues without it.
- Premium features will be shown in purple with a crown in both themes, through shared `PremiumMark`,
  `PremiumBadge` and `fb-premium` primitives and new `--fb-premium*` tokens, so users can tell them
  from features every league has. Their contrast is checked in the light and dark theme.
- The app reads each league's premium entitlements once, through `usePremium()` and `<PremiumGate>`,
  and fails closed while they load or if the request fails. A module the league admin switches off
  disappears without reloading, and the league menu shows a crown badge in Premium leagues.
- Managers can pick the captain from a player's options menu on the pitch when the league has the
  captain module. The action is premium-styled, moves the armband, clears it when the captain leaves
  the starting XI and locks after the first kick-off of the matchday.
- Premium formations sit in their own purple, crowned group in the formation selector. A lineup that
  uses one after the league admin switched the module off keeps it as the current value but cannot
  be saved until a standard formation is picked, and the selector locks after the first kick-off.
- The captain armband shows a visible "C" in the premium colour with a legend, tells you when it is
  cleared because the captain left the XI, and the formation and captain controls show the time left
  before the matchday lock. Premium formations carry a Premium badge.

## [0.8.3] - 2026-12-13

### Frontend

- The signed-out panel, the tour and the goal scene sit in the vertical middle of the page, with the scene below them at a size that fits a 900px-high window.

## [0.8.2] - 2026-12-13

### Frontend

- The signed-out gate leads with a value-led title, a shorter explanation and full-width Log in and Create account buttons, and shows a four-slide carousel with product captures (names blurred) beside the panel from 1000px. The strictly personal and limited use note moved from the last slide to the panel. The carousel moves with swipe, arrow buttons, dots or the arrow keys, never advances on its own, and is available in English and Spanish.
- The signed-out gate has a faint scene below the panel of a side-on player kicking a ball into a drawn goal (a still frame under reduced motion), a **Create account** button next to **Log in** with a line saying which to pick, and the Terms of Service and Privacy Policy note.

### Legal

- New Terms of Service (`/terms`) and Privacy Policy (`/privacy`) pages in English and Spanish, linked from the footer and from the sign-in and register screens ("By continuing, you agree to our…").
- Both pages link to LALIGA.com and LaLiga Fantasy.
- The league selector in the header explains, on hover, that you must log in to see your leagues when signed out.

### Documentation

- The captures of the lineup, the lineup builder and the players table blur other managers' names (ranking, squad titles and owners).
- `README.md` now leads with what the app does for a manager, including the lineup builder and automatic market rules. Technical setup moves below it, and the captures follow the reader's light or dark theme.
- The sixteen product captures in `README.md` and the guides show the current design, taken on 13 December 2026.

## [0.8.1] - 2026-12-13

### Auto market

- Rules can follow the end of a release-clause protection (`triggerKind: unlock`). A buy pays a rival's clause as soon as it unlocks, at most a percentage above the market value (0% by default in the dialog) or with no price limit, and never beyond your cash. A sell lists your player the hours you choose before the unlock (`hoursBefore`, 1–168).
- New rule side `raise`: 15 minutes before your player's protection ends, the worker increases their release clause by the percentage you armed, when your cash covers the whole increase. `AGENTS.md` now allows the worker this write for an armed rule. Migration `0007_auto_market_clause_protection.sql`.
- The rule dialogs offer the three options: *Its protection ends* when paying a release clause, *Before the clause protection ends* when selling, and **Raise clause automatically…** for a player in the *Selling* tab. Each previews when it acts and what it can cost.
- A sell or raise tied to the protection expires (`protection_ended`) if it could not act in time, instead of acting late. While one is armed, a failed pass is retried within five minutes.
- Fixed: a clause buy no longer fails for good when LaLiga omits the squad entry id; it waits for the next check.
- Fixed: editing a rule shows the player's market value now, not the value when it was armed.

### Documentation

- The PNG and SVG deployment diagram now show the OpenTelemetry Collector, Cloud Trace and Cloud Logging, and six secrets. They still omit the scouting and auto-market workers.

### Frontend

- With reduced motion on, dialogs and sheets open in place instead of appearing 24px off and jumping.
- **Make offer** in the lineup builder starts from the player's current market value. It used the value saved with the build, which could be below the minimum and leave **Send offer** disabled.

## [0.8.0] - 2026-12-12

### Observability

- New shared package `backend/observability` (`fantasy_observability`): pipe-separated log lines with per-field caps, opt-in `Traced` classes and `@traced` with one span and one latency line per call, request-id middleware, traced FastAPI router, redaction filter and OTLP export that is on by default only in production.
- `api`, `auth` and `scraping` depend on the package as an editable uv path dependency. Their images need the named build context `observability` (`additional_contexts` in Compose, `--build-context observability=backend/observability` in CI and manual builds). `poe test`, `poe lint`, pre-commit and CI cover the package. The API now requires Python 3.14, like the other services.
- The local collector (profiles `full`, `otel`) has a logs pipeline next to traces. Compose passes `APP_ENV`, `OTEL_ENABLED`, `OTEL_EXPORTER_OTLP_ENDPOINT` and a `laliga-fantasy-builder-*` service name to auth, API, both workers, the radar job and scraping; `poe up-otel` turns export on against the collector. With no profile nothing is exported and no service waits on the collector. `.env.template` and the service `.env.example` files document `APP_ENV`, `OTEL_ENABLED`, `LOG_FORMAT`, the `LOG_MAX_*` caps and `TRACE_*`; the OTLP endpoint is now a base URL (`http://otel-collector:4318`), not `.../v1/traces`. A blank `OTEL_ENABLED=` means unset.
- Auth logs through the shared package: pipe lines by default (`LOG_JSON=true` still selects JSON when `LOG_FORMAT` is unset), one access line per request from the shared request-id middleware, traced B2C and Fantasy clients, vault, repositories and use cases, and CLIs that log to stderr. Its own JSON formatter, tracing bootstrap and access-log middleware are gone. OTLP export now follows `OTEL_ENABLED` or production instead of starting whenever an endpoint is set.
- New guide [`docs/deployment/observability.md`](docs/deployment/observability.md): the line format, environment, local `otel` profile, which methods to trace and the security rules. `AGENTS.md` gains the tracing rule. Each service keeps a `tests/tracing_manifest.json` of its traced methods, built with `python -m fantasy_observability.inventory`; a new CI step, "Tracing conformance", fails when a method is traced or untraced by accident.
- Production runs an OpenTelemetry Collector that writes traces to Cloud Trace and logs to Cloud Logging. It authenticates with its own write-only service account key from a new `otel` secret, publishes no port, and nothing depends on it. The Python services run with `APP_ENV=production` and export to it. Terraform enables the two APIs and grants the narrow roles. Not yet applied: see the tracing upgrade steps in `infra/gcp/README.md`.
- The scraping parser opens DEBUG spans only for the page parse and each extractor family: about 20 per player page, no page content, under 5% extra parser test time.
- `fantasy_observability` loads its exports on first use: importing `traced` or `Traced` no longer pulls in the settings, the formatters or OpenTelemetry (about 11 ms instead of 320 ms), so short-lived processes such as the parser start fast.
- Every API CLI (`fantasy-*`, including `fantasy-radar-sync`) logs on stderr, runs in one root span `cli.<command>`, and flushes spans and logs before it exits. Stdout output is unchanged.
- The auto-market and scouting workers use the shared observability setup instead of `logging.basicConfig`: one root span and INFO line per tick, their own `service.name`, and a flush on SIGTERM. Every armed-rule write logs one audit line (`rule`, `action`, `claim`, `outcome`) and records the same fields on its span. Amounts and upstream bodies are never logged, and the claim-then-write order is unchanged.
- API services trace their orchestrating use cases (auto-market arming and evaluation, market and buyout writes, lineup save, scouting, lineup build, player detail, radar and club dossier) as DEBUG spans. The lineup solver and the radar sync and release steps add DEBUG `domain` spans. The lineup-builder tests run within 1% of their previous time.
- API repositories trace Fantasy writes (lineup, market, buyout, auto-market writer) and the auto-market and scouting state methods as DEBUG child spans of their route, plus the application database start and readiness check. SQL parameters and rows are never recorded, and writes still run exactly once.
- The API's outbound clients (LaLiga Fantasy, auth credentials, scouting grants, scraping, football data, OpenWeather and the OpenAI explanations) are traced: one INFO line and one CLIENT span per call, with host, method, path template and status, and never a bearer, token, id or upstream body.
- `fantasy_observability.http_event_hooks()` gives an httpx client hooks that put host, method, a path template without ids, and status on the sending traced span; `url_template` does the templating.
- Scraping configures logging and tracing: `LOG_LEVEL` and `LOG_JSON` become settings, every request gets a request id and one access line, and its spans join the API's trace. `ScrapingHttpClient.get` opens a client span with the host, method, path template and status. The scraper service, DataMB and official-standings fetches and the routers are traced. `fantasy-scraper` and `fantasy-parse` log to stderr. Robots, rate limits and retries are unchanged.
- `/health/live` and `/health/ready` count as health paths: they get no access line and no route span.
- `fantasy_observability.annotate` adds safe attributes to the span of the running traced call, and `RequestContextMiddleware` joins the caller's `traceparent`, so a service's spans share the calling service's trace even without the FastAPI instrumentation.
- The API finally configures logging: `LOG_LEVEL` and the legacy `LOG_JSON` are read, pipe lines are the default, and every request gets an `X-Request-Id` (accepted or new, echoed) and one access line; health checks get none. Routers are traced, the exception handlers mark the server span with the error type, and the auth, scouting-grant and scraping clients forward `X-Request-Id` and `traceparent`. `OTEL_SERVICE_NAME` and `OTEL_EXPORTER_OTLP_ENDPOINT` join the API settings.
- Redaction no longer mistakes a status code after `bearer` for a token, so `GET /internal/laliga/bearer 200` is logged as is.

### Documentation

- `docs/architecture.md` gains a "Logging and tracing" section and the collector in its system-context diagram. `ARCHITECTURE.md` and the Mermaid deployment diagram show the OpenTelemetry Collector, Cloud Trace and Cloud Logging and the sixth (`otel`) secret. The PNG and SVG exports predate the collector.

## [0.7.15] - 2026-12-10

### Frontend

- The lineup builder lists the next matchweek's fixtures with each club's LALIGA position and the favourite.
- Light mode uses a softer purple, and the builder's yellow and orange tones are slightly darker for contrast.
- The header keeps the app name centred on landscape phones and tablets, where the wider Options button had pushed it off centre.
- The header Options button shows only its icon at every width; its accessible name is unchanged.

## [0.7.14] - 2026-12-10

### API

- `GET /players/{id}/stats/profile` and the detail aggregate return `source_url`, the player's FutbolFantasy page.

### Frontend

- Dark mode gets the same soft page background as light: a lighter top, a grey glow and a faint coral wash.
- The next match card shows tall club crests whole instead of cutting them.
- The header centres the app name on portrait screens, and on wider screens centres the section tabs with the logo in the left corner.
- When the session expires, Market and Players outlook icons ask you to sign in again instead of disappearing.
- After choosing a section from the ☰ menu, the menu names the section on screen again once you scroll away, however you scroll.
- A player whose injury is marked over no longer shows an Injured alert because an old history entry is still open.
- The favorite button's tooltip lists what saving does as bullet points.
- Header icons move: the language globe turns on hover, the theme button swaps a sun and a moon, and the log-out door fades away on hover.
- Market and Players cards show a 66 × 88px photo whose top meets the name line and bottom the outlook icons.
- On screens narrower than 9:21, squad cards hide the market mark, starter probability and form icon; the tooltip still lists them.
- Fixture cards keep club names on one line on Mac screens: the W/D/L chips sit under the name and cards stay at least 250px wide.
- The player page's FutbolFantasy source badge links to that player's FutbolFantasy page in a new tab.
- The player form history offers Last 5, 10, 19 (half season) and 38 (whole season) instead of 5/10/20/40/60.
- A selected fixture's points read "pts" instead of "Fantasy pts".
- The previous and upcoming match headings line up with the other subtitles; their invisible white football icon is gone.
- Market and Players cards summarise form, starter likelihood, hierarchy and injury risk as one row of icons, with the words in a tooltip.
- The options button's dials slide along their tracks on hover and while the panel is open.
- The ☰ section menu button morphs into a ✕ while its menu is open.
- Abbreviated LALIGA standings headers (#, Pts, W, D, L, GF, GA, GD) explain themselves on hover, focus or tap.
- Formation, language and header select lists mark the chosen option with an arrow instead of a tick.
- **Filter squad** leads with a funnel icon, filled while filters are active.
- The next-match countdown ticks down to the second, such as `1d 09h 32m 05s`.
- Each club in the Lineup fixture panel shows its last five LALIGA results as W/D/L chips.
- The Teams masthead rank opens the LALIGA standings in a dialog, with the club's row marked.
- **Build lineup** uses a sparkle icon to signal AI generation.
- On phones the **Favorites and scouting** sheet spans the full screen width.
- The alerts bell swings briefly on hover; it holds still under reduced motion.
- The header logo is 44px, the height of the ☰ menu button; up to 1000px the app name sits centred beside it when there is room.
- The Teams news feed sits in a white bordered panel, like the injury cards.
- Teams news and injury links keep a gap between their text and the ↗ arrow.
- The Teams **Next match** label blinks softly; it holds still under reduced motion.
- Players cards end in a tinted footer band (owner, bids, Options) behind a hairline.
- The form arrows centre their glyph, and the value change is centred on the market value.
- The Teams masthead crest drops its grey tile and sits on the page background.
- Player names lead Market and Players rows and cards: 16px, bold, in the strongest ink.
- Hovering a player's portrait on Market and Players shows a **Details** strip along its foot,
  so it is clear the photo opens the player's details.
- On Market and Players cards the save bookmark no longer reaches over the portrait; its icon
  stays lined up with the position badge below.
- The Market and Players titles sit on the page background itself; the page colour fades in
  behind them only once the list scrolls under the pinned title.
- Hovering a squad player shows a tidy card: status, then season total, starter chance and form as
  label and value rows, with the data source in small type.
- The standings refresh arrow and the pitch's previous-lineups clock spin once, fast, on hover.
- Market options, Offers and the balance share one tidy row up to tablet width, with the balance
  captioned at the right edge; narrow phones put the balance on its own line above two equal
  buttons.
- The next match's coral square and **Next** tag pulse softly in the fixture panel (still under
  reduced motion).
- The Lineup builder carries an **Assistant** caption like the other toolbar controls and stands out
  with a coral outline and tint, while Save stays the one filled action.
- On iPad and other stacked layouts the Lineup pitch is now as wide as the squad panel below
  it, so pitch and squad tiles match.
- A faint coral wash now drifts slowly behind every page, in light and dark; it stays still when
  the system asks for reduced motion.
- Lineup, Teams and player details list their sections in one ☰ menu at the header's left corner
  instead of a sticky tab bar, which frees a row on every screen. The menu fades in, marks the
  section being read, and phones keep the header on one row.
- Hover, press and focus colour changes now ease in across the app instead of switching instantly.
- Lineup: the controls bar labels share one size, the squad panel on phones and tablets shows 16
  pitch-sized cards a page (was 9 larger ones), the fixtures heading shows the next match as a
  crest card with a short countdown, a forecast note shared by every match is said once, and
  update times use one quiet clock stamp.
- Teams: widget descriptions open from an (i) beside each heading instead of a visible line, the
  alternatives drop their four position colours for one neutral style, squad table rows show the
  player photo and alternate shading, and injury cards read as a short summary without dashes for
  missing facts. A long "Compare all players" link no longer makes the page scroll sideways.
- Player details: each headline average shows whether it is better, in line with or worse than the
  typical player in that position (median of LaLiga Fantasy matchweeks), the market value change
  has a trend icon and colour scale, injured or doubtful players get one alert under the header,
  the Favorite button explains what saving does, form values carry their units, results read
  Victory/Draw/Defeat and the radar reads "Better than 99 %" instead of "P99.4".
- Market and Players: rows are about 80px on desktop (were 130–177px) and phone cards about 250px
  (were 500–660px), with no captions; column headings are the filter buttons, and phones get one
  funnel beside the search. FSYP has a colour bar, value changes have trend icons, a current bid
  shows its amount inside **Bid placed**, the portrait opens the player's details, and the
  Market toolbar no longer overlaps the balance on tablets.

## [0.7.13] - 2026-12-09

### Automatic market rules

- A league check that fails now says why: the rules response carries `lastError` and
  `lastErrorAt` (`<step>:<category>:<status>`, e.g. `rules:fantasy_error:429`), and the worker
  logs the same reason without tokens or upstream bodies. Before, a `degraded` league recorded
  nothing, so a stalled list-only rule could not be diagnosed (migration
  `0006_auto_market_last_error.sql`).
- A timeout or dropped connection to LaLiga during a check now degrades the league and backs off,
  instead of escaping the pass and retrying every 30 seconds.

### Frontend

- Market and Players show one **Filters** button on phones and tablets instead of a wrapped row of column
  labels; it opens a sheet with every column's filter. Phone cards are tighter, the header and toolbar no
  longer stay pinned on landscape phones, and the standings retry button no longer shows empty scrollbars.
- On tablets and landscape screens the Lineup pitch is sized to fit between the header and the bottom
  navigation, so the whole formation shows without scrolling (never narrower than 320px).
- Club crests in player cards have a 44px touch area, and Market, Players and Lineup data labels are at
  least 12px (they were 9–11px).

### Tooling

- The `ux-best-practices` skill gained an audit procedure (`references/audit.md`): heuristic walkthrough,
  WCAG 2.2 AA checks, phone-specific checks and a severity-ranked report template.

## [0.7.12] - 2026-12-06

### Infrastructure

- The VM bootstrap now creates a persistent 2 GB swap file (`/swapfile`, `vm.swappiness=10`).
  On 2026-12-06 the e2-small ran out of its 2 GB of memory with no swap, and the
  disk thrashed until sshd stopped responding, so the `main` deployment failed. Existing VMs
  get the swap file the next time the new startup script runs.
- Every compose service now has a memory limit (`mem_limit`), so one that leaks is killed
  and restarted by Docker on its own instead of starving the host. The scraper gets the
  largest limit (512 MB) because it keeps up to 512 pages in memory.
- A new `fantasybuilder-autoheal.timer` restarts every minute any container Docker reports
  `unhealthy`. Docker's restart policy only acts when a process exits. The timer skips while a
  release, backup or radar job holds the operation lock.

### Scraping

- The scraping service's in-memory page cache is now bounded by size as well as by entry count:
  it evicts the least recently used pages above 128 MiB (`SCRAPER_CACHE_MAX_BYTES`, at most
  384 MiB; `SCRAPER_CACHE_MAX_ENTRIES` keeps the 512-entry limit). Before, 512 full pages could
  reach about 360 MB, since one page takes about 700 KB in memory, and push the container past
  its 512 MB limit. `/internal/health` reports `cache.bytes` and `cache.max_bytes`.

## [0.7.11] - 2026-12-06

### Tooling

- The pre-commit test hooks now run only the tests affected by the staged files instead of every
  suite: modified tests, tests importing a modified module or helper, and tests that name a
  modified fixture or contract file (`scripts/affected_tests.py`). CI still runs the full
  coverage-gated suites; `PRE_COMMIT_ALL_TESTS=1` restores a full local run.

## [0.7.10] - 2026-12-06

### Automatic market rules

- The *Auto market* sheet shows when a league's 30-day write permission expires and adds
  **Renew permission**: after a confirmation that counts the selling and buying rules it
  covers, it extends the permission and resumes a paused league, so recurring list-only rules
  keep running without being cancelled. New `POST /auto-market/leagues/{league_id}/grant` and
  `grantExpiresAt` in the rules response (migration `0005_auto_market_grant_expiry.sql`).
  Only a request with your JWT extends the permission; the worker never does. Upgrade the
  API before Auth.
- List-only sell rules (*Only list them*, *Never, I choose*) now keep the player on the market:
  they stay `listed`, list again at the current value whenever the listing ends, adopt a
  listing that already exists, and never accept offers. They end when cancelled, when the
  player leaves the squad, at their deadline or on a failed write. Rules already closed as
  done are not revived: arm them again once. The 30-day write delegation still applies
  and can be renewed.
- *List all my players…* includes players already on the market, and the arm dialogs, rule
  list and paused notice explain the relisting and the 30-day permission, in English and
  Spanish.
- A listing past its `expirationDate` no longer counts as being on the market, so the worker
  can list the player again even while the market snapshot still shows the lapsed row.
- Cancelling the last rule of a league now revokes its write permission under the same lock
  that arming uses, so a rule armed at that moment no longer loses its permission. Closing
  the sheet with the renewal confirmation open no longer moves focus into the closing sheet.

### Configuration

- `.env.template` defaults `AUTO_MARKET_DATABASE_URL` to the local development database, with
  the same password as `APP_DB_PASSWORD`.

### Documentation

- The GCP upgrade steps for the workers now save the new runtime keys into the VM snapshot
  before the new Compose file can reach it, and describe how to stop automatic market
  spending. The GCP guide also covers rebuilding lost Terraform state by import and the
  failed inline startup-script metadata updates.

## [0.7.9] - 2026-12-05

### Infrastructure

- The GCP VM boots its startup script from a private Cloud Storage bucket through
  `startup-script-url`: updating the inline `startup-script` metadata value, about 150 KB,
  kept failing with a Compute API deadline. The VM can only read that bucket. Each bootstrap
  change uploads an object named after its content, keeps the earlier ones and updates the
  short URL in place, and the `bootstrap` Terraform output shows which files change. On an
  existing VM the apply swaps the metadata key in place; reboot or rerun the startup-script
  runner to install the new host files.
- The GCP security check also reports service accounts or public principals with project
  storage write roles, and any non-read grant on the bootstrap bucket beyond project owners
  and editors.

## [0.7.8] - 2026-12-05

### Infrastructure

- On the GCP VM, PostgreSQL and Redis moved to a separate internal `db` network joined only
  by their clients, so the frontend, gateway, scraper and radar job can no longer reach
  them. Existing VMs need a Terraform apply, a startup-script run and a deployment.
- On the GCP VM, the frontend now restarts when Identity, Auth or API is recreated, so its
  proxy does not keep their previous addresses.
- Terraform disables the project's default service accounts, including the Compute Engine
  one, which the application never used.
- After a successful deployment, CI disables the enabled runtime secret versions except the
  new one and the previously running one, using a custom role that can only list and disable
  them. Apply Terraform first; until then deployments succeed with a warning.
- `scripts/gcp-security-check.sh` is a read-only drift check that fails on basic roles held by
  service accounts, SSH or RDP open to the internet, a `default` network, or more than two
  enabled versions of an application secret.
- CI now runs the host runtime, Compose isolation and security check tests.

## [0.7.7] - 2026-12-03

### Player radar

- The LaLiga 2026/27 eligibility policy requires 300 league minutes again: players below
  that, as reported by the radar source, are not published.
- The guarded refresh job takes `--cadence daily` besides the default `weekly`. A daily run
  claims one Madrid calendar day, runs on any weekday and ignores `--weekday`; a failed or
  interrupted run still consumes its slot, so DataMB is never retried the same day, and
  changing the cadence does not reopen a used day or week. A daily
  run refetches every profile saved before the current Madrid day, and an explicit
  `--refresh-days` replaces that rule.
- The DataMB adapter caches profiles for 12 hours instead of 24, so a daily run whose timer
  jitter fires a few minutes earlier than the previous day's no longer gets yesterday's
  numbers back from memory.

### Infrastructure

- `radar_refresh_cadence` (default `weekly`) lets Terraform run the radar refresh daily at
  07:10 Europe/Madrid. The timer is rendered from a template, `radar.env` carries the choice
  and `radar-sync.sh` passes `--cadence daily` to the CLI only for daily runs, so weekly runs
  also work on older API images; an unknown value fails before any command runs.
  Weekly stays the default and the runbook stages the switch.
- Nightly database backups upload again: the GCP VM may only create bucket objects, and
  `gcloud storage cp` also asked to read them, so every run failed with 403. The backup
  script now uses the create-only resumable upload API, which resumes after a dropped
  connection and has no total time limit, and verifies each stored checksum without loading
  the dump into memory. Existing VMs get the fix after a Terraform apply and a run of the
  startup script.

## [0.7.6] - 2026-12-01

### Frontend

- The Market balance box draws its focus ring on its own edge, so it no longer looks
  oversized when focus returns to it after the balance details close.
- The Players header groups **Favorites** and **Auto market** on the right; on phones they
  share one row at equal width under the title. The **New!** flag is smaller and sits on the
  Auto market button's top edge instead of widening it.
- Teams no longer runs wider than a phone screen: the page and section grids cap their
  column at the viewport, so the Performance and Lineup sections stop being cut on the
  right, and the Performance **About** summary wraps instead of ending in an ellipsis.
- The Players list is exposed to screen readers as a table, with column headers, one cell
  per column and the player name as each row's header.
- On touch screens, tapping a lineup tile also shows its help (score breakdown, starter
  probability, form), which was hover-only before.
- Lineup and player detail pages show skeleton placeholders in their final layout while
  loading, instead of a centred spinner.
- At 1000px and below the Market loading placeholder takes the card shape of the listings
  instead of a sideways-scrolling table, so the page no longer jumps when data arrives.
- The standings **Team** and **Last 5** column headers are translated (Equipo, Últimos 5).
- On phones the standings pin a narrower club column (168px with the rank instead of 240px),
  leaving room to scroll the statistics.
- Teams retry buttons show *Retrying…* while the club reloads, and the section bar measures
  the sticky header instead of assuming a fixed 140px offset.
- Account, LaLiga connection and scouting buttons show a specific busy label while they
  work (for example *Sending code…*, *Checking…*, *Refreshing monitoring…*).
- Position badges use one token-based neutral style in both themes; the unknown-position
  badge no longer puts dark text on mid grey and is marked by a dashed border.
- A sign-in, registration or verification error is linked to the form's fields, so screen
  readers read it with each field; sign-in marks both fields invalid.
- The header **Options** panel closes on Escape (returning focus to Options) or a press
  outside it.
- Small touch targets reach 44px: the balance help button, lineup builder checkbox rows,
  footer links and the sign-in page's inline links.
- Help tooltips on information-only triggers (definitions on the player page, team value
  history, the balance help, market cells) open with a tap on touch screens and close with
  another tap or a tap outside; menus wrapped in help no longer add an empty tab stop.
- The **Read article** link's accessible name starts with its visible text, followed by the
  headline.

## [0.7.5] - 2026-12-01

### Frontend

- The Auto market sheet splits **Selling** and **Buying** into tabs (each with its active
  rule count, active rules first) and folds finished rules into a collapsed **History**;
  a new `Tabs` primitive wraps Base UI tabs.
- Changing **Last N** or the market period on a player page shows one progress or failure
  message, with one Retry, in that section instead of a page banner plus a notice and
  Retry in every section.
- The player performance radar is its own **Performance profile** section with a section
  link, instead of filling the bottom of Overview.
- Using a builder result over an unsaved draft asks in its own dialog, starting on
  **Keep my draft**, instead of a note at the end of the long results list.

## [0.7.4] - 2026-12-01

### Frontend

- Teams sections with no data for a club keep their heading and say no information is
  available yet, instead of leaving a blank gap where section links land.
- When the market fails to load, a **Retry** button sits next to the error instead of
  pointing to **Refresh bids** inside the bids dialog.
- Players pagination has previous/next arrows and, like the news and injury histories,
  first/last page buttons when there are more than three pages.
- Auto market explains its unavailable actions: why a listed or running rule cannot be
  edited, why **List all my players…** is off, and why favourite rules cannot be armed.
- A disabled lineup **Save** explains how many positions are still empty instead of
  giving no reason.
- A page that fails to render no longer takes the header and navigation with it; the error
  stays inside the page area and clears when you open another section.
- When the LaLiga connection check fails, the gate offers **Log out** next to **Retry**, as
  its message already promised.

## [0.7.3] - 2026-12-01

### Frontend

- Toasts show a ✓ or ! icon and error toasts are announced as errors; lost matches on the
  player page use the failure colour instead of the primary coral.
- Current page and pressed range buttons share one selection style (dark border and
  underline bar) instead of the coral primary fill; active column filters fill their icon,
  underline the heading and are announced as filtered; a lineup tile picked for a swap shows
  an outline again (it referenced an undefined colour).
- Each view now has one filled (coral) action: the lineup builder button, extra builder
  results, release-clause, received-offer, scouting and connect-page helper buttons became
  outline or secondary.
- The market menu for your own listing no longer shows a permanently disabled
  **Immediate sell** entry.
- The lineup builder's **Cancel build** no longer looks destructive, and **Sell now** sits
  apart from **Put on the market** in sale steps.
- Starter likelihood on Teams uses the same colours as the Lineup tile (green when likely,
  red when unlikely); it was red for likely starters.

## [0.7.2] - 2026-12-01

### Frontend

- Cancelling a bid now asks for confirmation (**Cancel bid** / **Keep bid**) from every row menu
  and from My bids, and the success toast says "Bid cancelled" instead of "Bid updated".
- Bid dialogs show your balance and the listing's time left; the release-clause dialog shows
  your balance before and after paying and says the payment can't be undone.
- Loading the last saved or original lineup asks before discarding unsaved lineup edits.
- **List all my players…** lists the players (with market value) it is about to put on the
  market instead of only their count.
- Auto-market rule amounts use thousands separators, and buy rules state the maximum bid
  instead of leaving you to add 20% of the squad value to your cash.
- Rejecting a received offer now asks for inline confirmation, like accepting one.
- Cancelling an auto-market rule now asks for inline confirmation and shows its progress.
- Unlinking a sign-in provider on the account page now asks for confirmation.
- Squad and lineup-builder sale dialogs stay open while a sale is in flight, start on the safe
  choice for withdrawals and immediate sales, show a specific progress label, translate listing
  errors and label the own-listing actions **Modify listing** / **Withdraw listing**.
- Spanish: the balance help, release-clause placeholders, form ratings and the Players "Free
  Agent" owner (display, filter and search) are now translated; the minimum bid hint says
  "importe" instead of "saldo", and balance copy uses "pujas" for bids.
- Spanish: sale, withdrawal, offer and result-count sentences are translated as whole
  sentences (fixing word order such as "Vender … para …"); player market dates use the
  reader's locale instead of ISO dates; the match countdown, radar season, "Not published",
  "News article" and "No email" are translated.
- Sign-in, registration and account pages no longer show library or upstream error text; they
  show translated, actionable messages instead.

## [0.7.1] - 2026-11-27

### Identity

- Add `uv run poe seed-dev-user`, which creates or resets a verified mock user for local
  development without SMTP. It only runs against a loopback database (the Compose
  `postgres` host needs `ALLOW_DEV_SEED=1`), validates the password policy, and resets an
  existing account only if it is `dev@example.com` or `DEV_USER_FORCE=1` is set. It also
  refuses database URLs that override the host (`host`, `hostaddr` or several hosts).

### Infrastructure

- Add `infra/config-schema.json`, a locator that maps every secret to its local dotenv
  file, Secret Manager payload, consuming services and provider console, with a test that
  keeps it aligned with the example and local dotenv templates and rejects credential-like
  values. It holds no secret values.

## [0.7.0] - 2026-11-24

### Auto-market

- Worker: a rate-limited write keeps its rule armed, unexpected write errors fail the rule once
  instead of leaving it running, a rejected service token degrades the league instead of asking
  users to relink, and buy rules skip closed listings to bid on an open one.
- Rules: an edit that clashes with another live rule returns 409, re-saving a rule resumes a
  paused league, and cancelling no longer fails when the unused grant cannot be revoked.
- Compose: only the worker requires `AUTO_MARKET_SERVICE_TOKEN`; Auth starts without it.
- Market screen: when a polled rule turns `listed` or `executed`, reload the league's market,
  offers, squad, lineup and money. The worker writes in the background, so its listings were
  invisible until a manual page reload.
- Fix sell rules failing with `left_squad` when the league player card omits `playerTeamId`: the
  worker now confirms the squad entry on the roster instead of comparing it with `None`.
- Start `fantasy-auto-market-worker` from `scripts/dev-local.sh` (and stop it in
  `dev-clean.sh`): without it, armed rules were never executed in local development.
- Add list-only and list-now sell rules (`triggerKind: none`, `listNow`, migration
  `0004_auto_market_list_now.sql`): the worker lists a player on the next pass without
  waiting for its threshold, and a list-only rule never accepts an offer. A player that is
  already on the market is adopted instead of listed twice.
- Market screen: add an **Auto market** sheet (with a cycle icon) (rules grouped by selling, buying and history),
  **Auto-buy…** in each row's Options menu, and an arm dialog with a live preview of the
  threshold. Arming names the effect and asks for the spending cap on buys. English and
  Spanish copy included. See [frontend](docs/frontend.md#automatic-rules).
- Auto market: sort the sheet by concern. *Selling* holds the player list, **List all my players…**, the sell favorites and the active auto-sells; *Buying* holds the player search, the buy favorites and the active auto-buys; *History* follows. Each section says when it has no active rules.
- Auto market: show each player's photo, club badge, FSYP and market value when choosing a player to sell.
- Auto market: add **List all my players…** to put every squad player that is not on the market yet there at once (players already listed are left alone), and show the player's photo and club in the arm dialog. Players are only listed by default; one general rule (sell to an offer at a gain, or list when each value rises) can be applied to all of them, and any single player can have their own. When none of the rules can be armed, the message now reflects the real failure instead of always saying the rule was rejected.
- Auto market: the sell arm dialog can list a player right away and either never sell automatically or accept an offer from a gain or amount.
- Auto market: search any player to auto-buy them even when they are not on the market (the rule waits and bids only within the target value), and add the **Auto market** button to the Players page.
- Market screen: group **Favorites**, **Auto market** and **My bids** into one **Market options** menu beside Offers, keeping the balance on the same line on desktop and the two buttons side by side on phones.
- Auto market: add **Auto-buy favorites…** and **Auto-sell favorites…** to arm rules for several favorite players at once, at their market value or at an amount (no backend change: they use absolute-trigger rules).
- Auto market: flag the feature with **New!** until it is opened once in this browser.
- Auto market: list players already on the market (or with an offer) in the sell picker and adopt their listing, and relist a player automatically when its listing lapses without an accepted offer instead of closing the rule.

- Auth issues a separate, expiring `auto_market_write` delegation (migration 0007) that a
  user JWT creates and revokes per league. Redemption needs the new
  `AUTO_MARKET_SERVICE_TOKEN`, which must differ from the scouting and ordinary service
  tokens. Unlinking, re-pairing and connection changes revoke these grants.
- Add the `/auto-market` API: users arm one-shot sell and buy rules with a relative or
  absolute market-value threshold, priced at the threshold or at market value, and stored
  in application PostgreSQL (migration `0002_auto_market.sql`). Rules, their derived
  threshold and attempt history are readable, replaceable and cancellable; cancelling the
  last live rule revokes the write delegation. See
  [automatic market rules](docs/api/auto-market/README.md).
- Add the auto-market executor: a pass lists a player when its value reaches a sell
  threshold and accepts the best pending offer at or above a stored floor, bids on market
  listings, and pays unlocked, unshielded release clauses, within `maxSpend`, cash, bidding
  and squad-size limits. Each write is claimed first and never retried.
- Add the `fantasy-auto-market-worker` process and `auto-market-worker` Compose service
  (local and Google Cloud). The new `AUTO_MARKET_SERVICE_TOKEN` is provisioned to Auth and the
  worker only; existing installations must add it before upgrading.
- Document the policy change: arming an auto-market rule is the user's confirmation, and
  its worker is the only background process allowed to write. Scouting, CLIs and
  browser-session flows remain read-only.

### Versioning

- Set the application, API, auth and scraping packages, their OpenAPI documents and the
  scraper user agent to 0.7.0.

## [0.6.2] - 2026-11-17

### Deployment

- Fix image publishing failing with `No valid published digest` after a successful push.
  `scripts/publish-images.sh` read the first `RepoDigests` entry, which is not always the
  Artifact Registry one. It now selects the entry for the target registry path and falls
  back to the digest printed by `docker push`. It still fails closed and leaves no
  `release-images.env` unless all five digests are valid.

### Versioning

- Set the application, API, auth and scraping packages, their OpenAPI documents and the
  scraper user agent to 0.6.2.

## [0.6.1] - 2026-11-13

### Lineup builder

- Plans may end in debt, down to 20% of the final squad value (rules version
  `2026-11-12.1`). Each plan reports `funding_status` (funded, within the debt limit,
  or needing more sales), its `final_floor`, any `shortfall` and `listing_suggestions`.
- Add a **Non-negative balance at kickoff** option. Plans then sell until the balance
  reaches 0, crediting the highest pending offer at its amount (including offers below
  market value) and, with the advanced **immediate sale** option, selling at half the
  market value for the remaining shortfall. When that is not enough, plans list players
  to put on the market; listing money is never counted as cash. Starters are never sold
  or listed. The new request fields are validated against their prerequisite (422
  otherwise); API and CLI defaults are unchanged.
- Suggest bid amounts: the market value, plus 1 € when other managers have bid, or the
  advanced **Maximum profitable bid** from 14-day market momentum. A bid below the
  minimum return is not planned and the build reports `bid_below_min_return`; incomplete
  history keeps the default bid. The bid dialog starts from the suggestion, and clause
  steps show a conditional direct offer that never funds a plan.
- Result cards offer **Accept offer**, **Sell now** and **List for sale** confirmations,
  one per action. **Use as draft** no longer depends on cash, since setting a lineup costs
  nothing; a negative balance only shows a note.
- Purchase and sale recommendations start checked in the builder dialog, and the options
  are grouped into Purchases, Sales and Balance. External starters must also outscore the
  owned player they replace.
- A forecast for the target round now takes precedence over an ongoing injury in the
  injury history. Without such a forecast, an ongoing injury still excludes the player.
- Fix a failed accept, sale or listing showing as confirmed in the results, which hid
  its button and the retry. Accept a decimal comma in **Minimum return (%)**.
- Fix a suggested bid's return rate serializing in exponent form, which the browser
  rejected as an invalid response. See the [lineup builder](docs/api/lineup-builder.md).

### Versioning

- Set the application, API, auth and scraping packages, their OpenAPI documents and the
  scraper user agent to 0.6.1.

## [0.6.0] - 2026-11-11

### Frontend UX pass

- Link names across the app: club names and crests, player names, bid sellers, managers,
  positions and a club's squad now open their Teams, Players or Lineup views through shared
  `ClubLink`, `PlayerLink` and `ManagerLink` components. A crest shared by two clubs
  resolves to neither. See [Linked data](docs/frontend.md).
- Group the Lineup fixture matches by day, each day with its own heading and list, mark the
  next match, put the kickoff time first on the cards and move the matchweek navigator to the
  panel's right edge. The list slides in the direction of the matchweek change.
- Add icons to the section tabs, swap the Players and Teams icons and group the mobile options
  menu into preferences, league and account. A persistent alerts bell opens the scouting
  dialog on the current page; signed-out visits drop a stale `?scouting=` link and the dialog
  returns focus to its opener.
- Show the availability column filter as an accessible checkbox list with hints and let the
  squad filter adapt to phone, iPad and Mac; a group is highlighted by its selection, not by
  its translated text. Redesign the player option dialogs with a team page entry and mark your
  own listed players on the squad cards.
- Fit the Players, Market and squad lists on tablets and phones: three players per row and
  nine at a time on narrow screens, compact fixture cards, a reworked Market top panel with
  the balance first and a shared Teams section tab bar.
- Load Market, Players, Teams and player details on demand and warm their code and first
  read-only requests on hover, focus or touch. Prefetch and screens share one `staleTime`, so
  hovering never refetches fresh data. Content fades in on section change and dialogs and
  sheets animate with shared `--fb-motion-*` tokens, all zeroed under reduced motion.
- Open the Teams hierarchy list when its `#team-hierarchy` link is followed while the section
  is already mounted.

### Lineup builder

- Generate lineups when the estimated balance is already negative. The trade planner keeps
  each sale and purchase step at or above `min(starting balance, -20% of squad value)`, so a
  plan that does not worsen a deficit already past the debt limit is accepted, while purchases
  still need `market value <= cash + 20% of squad value`. See the
  [lineup builder](docs/api/lineup-builder.md).

### Versioning

- Set the application, API, auth and scraping packages, their OpenAPI documents and the
  scraper user agent to 0.6.0.

## [0.5.0] - 2026-11-10

### Teams

- Add a **Teams** tab (`/teams`, `/teams/{clubId}`) with one dossier per current LaLiga
  club: a crest strip to switch clubs, league position and points, and sticky
  Performance, Players, Lineup and News & Injuries sections. The club and the
  `section`, `competition` and `window` filters live in the URL.
- Performance shows wins, draws, losses, W/D/L form chips, the home/away split and goals
  for a competition (National league, European, Domestic cup, Other) over the last 5, 10,
  20 or whole-season matches, beside previous and upcoming matches with competition
  logos, linked clubs and a highlighted next match.
- Players shows the top three MVPs by FSYP with photo, age, form, last five LaLiga points,
  starter likelihood and radar, a sortable squad table of LaLiga season totals that folds
  players without minutes, and a Hierarchy levels dialog.
- Lineup shows the predicted XI on the Lineup pitch with form and FSYP on each token, a
  coach report, collapsible alternatives with hierarchy, and a starter dialog with a radar,
  the last five matches and market buttons.
- News & Injuries merges the club news feed and injured players. Known Spanish wording is
  translated from local maps; other text uses on-demand translation.
- Describe each widget with an About line, show a pulse ring and per-section skeletons
  while a dossier loads, and announce a failed club index or dossier instead of drawing
  an empty page. Phones get equal-width section tabs and icon-only competition filters.
- Add the read-only clubs API (`GET /clubs`, `/clubs/{club_id}` and
  `/clubs/{club_id}/roster-stats`) and private scraping routes for the club page and the
  full capped news changelog. Cup and European matches take their venue from the club's
  own printed name, and unrecognised competitions stay in the Other group.
  See the [Clubs API](docs/api/clubs/README.md).
- Refresh the README and frontend gallery with sixteen captures of Lineup, Market,
  Players, Teams, player details and the lineup builder in both themes.

## [0.4.0] - 2026-11-05

### Favorites and scouting

- Confirm favorite saves and removals with localized success toasts after persistence;
  preserve clear error and partial alert-activation feedback.

- Align offer and release-clause indicators in fixed slots across Market and Players
  rows. Stack notification and clause indicators in one column within the name
  field and vertically center the bookmark and name alongside them.

- Align 44px row bookmarks before player names in Market and Players; highlight
  saved player portraits with `#FFC2BF` without tinting whole rows. Keep toolbar
  labels on one line and wrap complete destination buttons on narrow screens.
- Make notification close controls usable with touch, mouse and keyboard; use
  compact body text and keep the notification stack above mobile navigation.
- Update setup and infrastructure upgrade instructions for the app database,
  shared-image worker, runtime secrets and three-database backup/recovery sets.

- Compact favorite cards with grouped market/clause status, recent form badges and
  collapsible alert settings that keep the saved configuration visible. Add inline
  save errors and consistent keyboard, touch and theme styling.
- Accept authenticated league responses that omit the optional manager block when
  enabling scouting. Resolve ownership from the caller's roster so own sales remain
  excluded, and stop stale host workers during development restarts.

- Persist favorite players across devices and share bookmarks across Market, Players
  and player details. Import existing device favorites without enabling alerts.
- Add a shared Favorites/Alerts sheet with basic player information, search, filters,
  per-league settings and return navigation that preserves browsing context.
- Monitor official and rival listings and clause unlocks with the website closed.
  Configure advance warnings at 1, 6 or 24 hours; keep a persistent in-app inbox with
  unread counts and explicit read actions.
- Add isolated PostgreSQL app storage, revocable Auth delegations, a separate read-only
  worker, account cleanup, CLI reads and backups for the new database. Existing volumes
  need app database provisioning and the new runtime secrets before deployment.

### Development deployment

- Automatically activate published main-branch images on the development VM
  through a separate federated deployment identity and IAP. Preserve runtime
  secrets, serialize deployments, skip superseded commits, and check HTTPS after
  the existing deployment helper completes its container health checks.

## [0.3.0] - 2026-11-04

### Spanish and English

- Add Spanish and English application copy, structured football and Fantasy
  labels, and locale-aware dates, numbers and countdowns. Save the language
  preference and preserve open dialogs, drafts and pagination when switching.
- Keep language and light/dark controls inside the Options menu on mobile and
  desktop, removing the extra row of controls from the compact header.
- Add a globe-only language selector beside the theme control, with a localized
  accessible name, keyboard selection and a 44 × 44px target in both themes.
- Translate FutbolFantasy news headlines and injury prose into English through
  isolated browser readers. Keep source text available when translation fails.
- Complete market action, bid-limit, offer and release-clause messages; refine
  football terminology and use «pronóstico» for match weather forecasts.
- Use explicit translation keys and parameters for complete messages and counts.
  Preserve club/player/manager identities, translate existing notifications when
  switching languages, and simplify isolated prose readers to return text only.
- Resize value/form tooltips to contain translated content on narrow screens.

### Documentation and release metadata

- Document language selection, explicit message keys, locale-aware formatting,
  isolated prose translation, source fallback and localization validation.
- Align Python package versions, runtime service versions, the scraper User-Agent
  and generated OpenAPI documents with v0.3.0.
- Product gallery captures remain dated 27 October and do not show the new
  language controls. English scraped prose translation requires access to the
  external translation service; failed requests preserve the Spanish source.

## [0.2.1] - 2026-11-03

### Weekly radar refresh

- Enable the Terraform-managed weekly refresh by default, keeping Wednesday
  07:10 Europe/Madrid scheduling with up to ten minutes of randomized delay.
  Installations can opt out with `radar_discovery_enabled = false`.
- Load public host configuration in the radar systemd service so Docker Compose
  receives the required `APP_DOMAIN`.
- Check that catalog, registry and audit files are nonempty and the captures
  directory exists before starting the weekly attempt, avoiding consumption of
  the weekly slot when those deployment inputs are missing.
- Update API and scraping configuration examples and document bootstrap,
  deployment and timer verification on an existing VM. Production activation
  still requires reviewed data, service configuration and Terraform/bootstrap;
  this release does not perform a live deployment.

### Release metadata

- Align Python package versions, runtime service versions, the scraper User-Agent
  and generated OpenAPI documents with v0.2.1.

## [0.2.0] - 2026-11-03

### Player performance profiles

- Added seven-axis performance radars for goalkeepers, centre-backs, full-backs,
  midfielders, wingers, and strikers, with an accessible metric table and
  responsive light and dark layouts.
- Place Performance profile inside Overview, below Fantasy outlook. Remove
  repeated player identity details and group provenance, dates, reference-sample
  limitations, and percentile guidance under Source and methodology.
- Pin radar requests and comparisons to 2026/27 and remove the season selector.
  Hide the subsection when no published profile exists, load profiles near the
  viewport, and preserve displayed data when a refresh fails.
- Validate comparison compatibility on the server and offer comparisons only
  when metric definitions and reference populations are verified.
- Show the player's current age in Overview when a birth date is available,
  calculating completed years using the current date in Europe/Madrid.

### Radar simplification

- Serve only pinned local publications; retire request-time mappings and reject
  legacy store configuration explicitly. Keep reviewed ingestion imports.
- Share derived publication views and extract weekly orchestration into a typed
  application service. Separate frontend queries, comparison UI and methodology.

### Radar data and operations

- Added authenticated radar API and CLI reads, validated response contracts,
  and a private, opt-in DataMB adapter with robots checks, rate limits, and
  restricted profile URLs.
- Added master-ID catalog inventory, versioned identity review, observed profile
  discovery, six-role metric audits, and explicit coverage and absence reasons.
- Added checkpointed ingestion, validation, immutable publication, provenance
  checks, reporting, and rollback. API reads use local publications without
  starting provider ingestion from the browser.
- Expanded discovery to all 20 LaLiga clubs for 2026/27. Removed the initial
  300-minute cutoff, restoring the 26 previously excluded players. The local
  publication verified on 3 November contains 333 players and 348 role snapshots;
  238 active-roster players remain unresolved. The latest review added 66 players;
  two observed profile links remain pending after returning HTTP 404.
- Added Terraform-managed weekly discovery on the existing VM for Wednesday
  at 07:10 Europe/Madrid, with read-only policy inputs, a durable attempt guard,
  and opt-in activation. Removed the recurring LLM task; local checks remain available.

- Removed the superseded two-club manifest, retired daily timer template,
  duplicate job environment example, and product preview route. Keep shared radar
  fixtures outside production source for contract and browser regression tests.

### Documentation and availability

- Updated API schemas, frontend guidance, deployment configuration, and radar
  runbooks. Removed superseded plans, temporary research, and pilot reports,
  consolidating current operational and release requirements.
- Aligned Python package metadata, runtime service versions, and generated
  OpenAPI documents with v0.2.0.
- Published datasets and reviewed captures remain outside Git and require durable
  storage configuration. Production timers remain disabled. Native DataMB
  comparisons remain unavailable until their reference population is verified;
  missing data is never replaced with invented values.

## [0.1.1] - 2026-11-01

### Lineup and planning

- Added squad filters for position, season Fantasy points, club, starter
  probability, form, and availability, with draft previews and explicit apply,
  cancel, and clear actions.
- Added current-form icons, season points, and starter-probability badges to
  squad cards. Load profiles in parallel and reveal the squad together once
  requests settle; pagination and swaps do not replay the entrance animation.
- Highlight empty editable lineup positions and eligible squad replacements.
  Highlight scorers and goalkeepers with a played clean sheet on fixture lineups.
- Explain fixture points with event counts, signed points, and DAZN ratings.
  Manager rankings show the active matchweek score alongside season totals,
  retaining the previous week until the next matchweek starts.
- Group player actions into Market, Details, and Lineup, fix clipped squad
  pagination borders, and keep standings names on one line.
- Show the next kickoff countdown once in the fixture panel.

### Market and visual system

- Enlarge footballer portraits and comparison rows, add manager avatars to
  sellers and owners, and identify LaLiga listings with a compact logo.
- Keep comparison details visible in labeled phone cards and horizontally
  scrollable tablet rows. Align yellow and orange signals across the interface.
- Replace the market expiry rail with a warning icon during the final minute.
- Treat omitted market bid counts as zero while preserving null or invalid
  counts as unavailable.

### LaLiga linking

- Added a guided macOS helper for linking a cloud account, with verified-account
  confirmation and a return to the website after pairing. Preserve existing
  native callback handlers instead of replacing another application's handler.
- Added optional desktop manual pairing using a copied native callback URL,
  server-held PKCE, and owner- and browser-bound state.
- Let users choose among enabled browser, manual, and helper methods. Refresh
  the website connection status on focus and offer an explicit connection check.
- Keep the interactive application sign-in window open during terminal account
  confirmation; an empty response repeats the prompt.

### Documentation and availability

- Updated linking setup, authentication contracts, release checks, cloud helper
  instructions, and frontend behavior documentation.
- Manual pairing and helper advertising remain disabled by default and require
  their documented live compatibility checks before deployment. Browser pairing
  still requires an approved HTTPS callback; an installed background helper
  remains planned work.
- The product gallery retains its dated 27 October captures; it does not depict
  every interface change in this version.

## [0.1.0] - 2026-10-27

### Application and identity

- Introduced the React application with one frontend origin, responsive Lineup,
  Market, and Players navigation, light and dark themes, shared dialogs and
  fields, loading and error states, and keyboard-accessible controls.
- Replaced Keycloak and custom application sessions with Better Auth. Added
  username/email and password sign-in, registration, email verification,
  password recovery and reset, account settings, session management, and
  application JWT issuance. Google, Facebook, and Apple are supported when
  their provider credentials and callbacks are configured.
- Added branded verification and recovery email through authenticated SMTP,
  with Resend as the documented provider. Enforced password rules on the
  server and in registration/reset flows.
- Kept LaLiga authentication in a separate service with browser and native
  pairing, encrypted connection storage, bearer refresh, and private bearer
  exchange for authenticated API calls. Bound browser callbacks to the session
  that initiated pairing and hardened state, nonce, PKCE, and account isolation.

### Lineup and planning

- Added league selection, manager rankings, opponent-team views, current and
  historical lineups, formation editing, full-lineup save, squad paging, player
  actions, team value, and matchweek scores.
- Added the current/next matchweek panel with fixtures, results, club crests,
  Madrid-local kickoff times, optional stadium forecasts, and independent
  fixture navigation.
- Added a LALIGA club standings widget with completed-match totals and form,
  reconciliation against the official table, refresh and failure states, and
  an optional API-Football source.
- Added the authenticated, read-only lineup builder. It evaluates owned,
  market, and opponent players, mandatory players, formations, budget and
  deadline constraints, and produces ranked starting XIs, explanations,
  projections, and ordered trade plans. The browser streams build progress and
  can apply a recommendation as a local draft; acquisitions require separate
  manual confirmation.

### Market and players

- Added the league market with search, column filters, form history, player
  availability, value changes, seal countdowns, balance and debt guidance,
  bid counts, active bids, and projected spending.
- Added user-confirmed bidding, bid modification/cancellation, listing
  withdrawal and sale actions, direct offers, received-offer review and
  accept/reject actions, and release-clause purchase flows with eligibility
  and lock explanations.
- Added the player catalog with search, filtering, pagination, ownership,
  favorites, recent form, market actions, and responsive rows.
- Added player profiles that combine Fantasy catalog data with fixture form,
  per-match averages, market-value history, recent/upcoming matches, weather,
  news, injuries, and availability. Partial stat-source failures retain
  available sections and identify failed segments.

### Services and contracts

- Added separate API domains for leagues, teams, players, calendar, market,
  buyout, standings, and lineup recommendations, with generated OpenAPI and
  endpoint-schema documentation.
- Added a private scraping service and offline parser for FutbolFantasy player
  profiles and match data, plus official standings extraction. Scraping routes
  use a service token, respect robots and rate limits, and hold no LaLiga
  credentials.
- Added read-only analysis CLIs and browser-session flows for supported
  domains. Automated flows do not place bids, pay clauses, activate shields,
  or save lineups.
- Enforced Pydantic and Zod validation across HTTP boundaries, verified JWT
  subject authorization, encoded upstream path segments, explicit write
  schemas, and fail-closed handling of unexpected upstream payloads.

### Operations and documentation

- Added Docker Compose development and HTTPS deployment configurations,
  separate identity and vault databases, and a cost-focused Google Cloud
  Terraform template with networking, secrets, backups, and image deployment.
- Split CI into test, build, and deploy stages and added image publishing after
  successful main-branch builds.
- Added service, API, architecture, authentication, and frontend guides. The
  product gallery contains ten browser captures from a signed-in application
  session, covering five views in both themes.

### Availability notes

- Direct social providers require their own configured credentials and callback
  registrations. Browser LaLiga linking depends on the approved redirect URI;
  the local cloud helper and LaLiga SSO flows remain proposals.
- The default standings mode covers completed matches. Live provider coverage
  and external release checks remain subject to provider access and validation.
