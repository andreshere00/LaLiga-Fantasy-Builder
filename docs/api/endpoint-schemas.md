# Fantasy Builder API — endpoint schemas

Machine-readable source of truth: [`backend/api/openapi.json`](../../backend/api/openapi.json)
(OpenAPI 3.1). Regenerate this file after route or schema changes:

```bash
cd backend/api
uv run generate-openapi
uv run generate-endpoint-schemas
```

From the repo root:

```bash
uv run poe generate-openapi
uv run poe generate-endpoint-schemas
```

This document covers **`backend/api`** (port 8001). Auth service routes on port 8000
are not included here.

## Authentication (common input)

| Location | Name | Type | Required | Description |
|----------|------|------|----------|-------------|
| Header | `Authorization` | string | Yes* | `Bearer <internal JWT>` from `GET /auth/token` |

\* Not required for `/health`, `/health/live`, and `/health/ready`.

## Error responses (common output)

| HTTP | Schema | Body |
|------|--------|------|
| 401 | `ErrorResponse` | `error`, `detail` — unauthorized or `needs_reauth` |
| 422 | `HTTPValidationError` | FastAPI validation (`detail` array) |
| 502 | `ErrorResponse` | Auth or Fantasy upstream failure |
| 503 | `ErrorResponse` | Fantasy upstream unavailable |

Protected routes also declare these error shapes in OpenAPI; successful responses
below omit repeated error tables.

### ErrorResponse

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `error` | string | yes |  | Machine-readable category |
| `detail` | string | yes |  | Human-readable message (no tokens) |

## Tag: `health`

Liveness and readiness probes.

### `GET` `/health`

Liveness probe

**Security:** none

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `HealthResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `status` | string | yes |  |  |

Full nested fields: [`HealthResponse`](#healthresponse).


### `GET` `/health/live`

Liveness probe

**Security:** none

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `HealthResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `status` | string | yes |  |  |

Full nested fields: [`HealthResponse`](#healthresponse).


### `GET` `/health/ready`

Readiness probe

**Security:** none

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `HealthResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `status` | string | yes |  |  |

Full nested fields: [`HealthResponse`](#healthresponse).


## Tag: `me`

Application identity and credential probes.

### `GET` `/laliga/credential-probe`

Probe LaLiga bearer availability

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `LaligaCredentialProbeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `user_id` | string | yes |  |  |
| `has_bearer` | boolean | yes |  |  |
| `expires_at` | integer | yes |  |  |

Full nested fields: [`LaligaCredentialProbeResponse`](#laligacredentialproberesponse).


### `GET` `/me`

Get authenticated application user

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `MeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `user_id` | string | yes |  |  |
| `email` | string | no |  |  |
| `name` | string | no |  |  |

Full nested fields: [`MeResponse`](#meresponse).


## Tag: `leagues`

LaLiga Fantasy league reads (standing, activity, teams). Thin authenticated proxies of competition league resources.

### `GET` `/laliga/leagues-probe`

Probe Fantasy leagues connectivity

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `LeaguesProbeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | yes |  |  |
| `league_count` | integer | yes | min=0 |  |
| `league_ids` | array[string \| integer] | no |  |  |

Full nested fields: [`LeaguesProbeResponse`](#leaguesproberesponse).


### `GET` `/leagues`

List competition leagues

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** array of `FantasyLeague`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `access` | string | no |  |  |
| `type` | LeagueType | no |  | Fantasy league type metadata. |
| `managersNumber` | integer | no |  |  |
| `name` | string | no |  |  |
| `config` | LeagueConfig | no |  | League configuration. |
| `isDuplicated` | boolean | no |  |  |
| `isSecondRound` | boolean | no |  |  |
| `description` | string | no |  |  |
| `premium` | boolean | no |  |  |
| `team` | LeagueTeamSummary | no |  | Caller's team summary embedded in a league object. |


### `GET` `/leagues/{league_id}/activity/{page}`

Get paginated league activity

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `page` | integer | yes | min=0 | Activity page index (typically starts at 0). |

#### Outputs

**HTTP 200:** array of `ActivityItem`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `activityTypeId` | integer | no |  |  |
| `amount` | integer | no |  |  |
| `createdAt` | string | no |  |  |
| `playerMasterId` | integer | no |  |  |
| `user1Id` | integer | no |  |  |
| `user2Id` | integer | no |  |  |
| `weekNumber` | integer | no |  |  |
| `msg` | string | no |  |  |
| `message` | string | no |  |  |
| `description` | string | no |  |  |


### `GET` `/leagues/{league_id}/standing`

Get overall league standing

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** array of `StandingRow`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `points` | integer | no |  |  |
| `livePoints` | integer | no |  |  |
| `team` | StandingTeam | no |  | Team row nested under standing. |
| `teamId` | string \| integer | no |  |  |
| `name` | string | no |  |  |


### `GET` `/leagues/{league_id}/standing/{week}`

Get league standing for a matchweek

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `week` | integer | yes | min=1 | Matchweek number. |

#### Outputs

**HTTP 200:** array of `StandingRow`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `points` | integer | no |  |  |
| `livePoints` | integer | no |  |  |
| `team` | StandingTeam | no |  | Team row nested under standing. |
| `teamId` | string \| integer | no |  |  |
| `name` | string | no |  |  |


### `GET` `/leagues/{league_id}/teams`

List league teams and managers

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** array of `LeagueTeam`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `managerId` | integer | no |  |  |
| `banned` | boolean | no |  |  |
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `fixturePoints` | integer | no |  |  |
| `startingWeek` | string | no |  |  |
| `teamMoney` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `teamValue` | integer | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `players` | array[SquadPlayer] | no |  |  |
| `loanedPlayers` | array[JsonValue-Output] | no |  |  |


### `GET` `/leagues/{league_id}/teams/{team_id}`

Get team roster and clauses

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `team_id` | string | yes |  | Fantasy team identifier. |

#### Outputs

**HTTP 200:** `TeamDetail`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `managerId` | integer | no |  |  |
| `banned` | boolean | no |  |  |
| `position` | integer | no |  |  |
| `startingWeek` | string | no |  |  |
| `teamMoney` | integer | no |  |  |
| `playersNumber` | integer | no |  |  |
| `teamValue` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `players` | array[SquadPlayer] | no |  |  |
| `loanedPlayers` | array[JsonValue-Output] | no |  |  |

Full nested fields: [`TeamDetail`](#teamdetail).


## Tag: `teams`

LaLiga Fantasy team money and lineup reads/writes. Thin authenticated proxies of competition team resources.

### `GET` `/teams/{team_id}/lineup`

Get current team lineup

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `team_id` | string | yes |  | Fantasy team identifier. |

#### Outputs

**HTTP 200:** `TeamLineup`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formation` | LineupFormation | no |  | Formation block nested under a Fantasy lineup response. |
| `teamId` | string \| integer | no |  |  |
| `weekNumber` | integer | no |  |  |

Full nested fields: [`TeamLineup`](#teamlineup).


### `PUT` `/teams/{team_id}/lineup`

Replace the current team lineup

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `team_id` | string | yes |  | Fantasy team identifier. |
| body | `goalkeeper` | string \| integer | yes |  |  |
| body | `defender` | array[string \| integer] | yes |  |  |
| body | `midfield` | array[string \| integer] | yes |  |  |
| body | `striker` | array[string \| integer] | yes |  |  |
| body | `tactical_formation` | array[integer] | yes |  |  |
| body | `coach` | string \| integer | no |  |  |
| body | `captain` | string \| integer | no |  |  |
| body | `bench` | JsonObject-Input | no |  |  |

#### Outputs

**HTTP 200:** `TeamLineup`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formation` | LineupFormation | no |  | Formation block nested under a Fantasy lineup response. |
| `teamId` | string \| integer | no |  |  |
| `weekNumber` | integer | no |  |  |

Full nested fields: [`TeamLineup`](#teamlineup).


### `GET` `/teams/{team_id}/lineup/week/{week}`

Get team lineup for a matchweek

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `team_id` | string | yes |  | Fantasy team identifier. |
| path | `week` | integer | yes | min=1 | Matchweek number. |

#### Outputs

**HTTP 200:** `TeamLineup`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formation` | LineupFormation | no |  | Formation block nested under a Fantasy lineup response. |
| `teamId` | string \| integer | no |  |  |
| `weekNumber` | integer | no |  |  |

Full nested fields: [`TeamLineup`](#teamlineup).


### `GET` `/teams/{team_id}/money`

Get team cash and investment

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `team_id` | string | yes |  | Fantasy team identifier. |

#### Outputs

**HTTP 200:** `TeamMoney`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `teamMoney` | integer | no |  |  |
| `teamInvestment` | integer | no |  |  |

Full nested fields: [`TeamMoney`](#teammoney).


## Tag: `calendar`

Matchday calendar and stats (public Fantasy reads). Requires an internal JWT; upstream calls omit the LaLiga bearer.

### `GET` `/calendar/current`

Get current matchday

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `CurrentWeek`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `isLive` | boolean | no |  |  |
| `nextWeek` | integer | no |  |  |
| `previousWeek` | integer | no |  |  |
| `weekNumber` | integer | no |  |  |
| `openingWeekDate` | string | no |  |  |
| `closingWeekDate` | string | no |  |  |

Full nested fields: [`CurrentWeek`](#currentweek).


### `GET` `/calendar/weeks/{week}`

Get fixtures for a matchday

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `week` | integer | yes | min=1 | Matchweek number. |

#### Outputs

**HTTP 200:** array of `Fixture`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `matchDate` | string | no |  |  |
| `date` | string | no |  |  |
| `time` | string | no |  |  |
| `localId` | integer | no |  |  |
| `visitorId` | integer | no |  |  |
| `matchState` | integer | no |  |  |
| `localScore` | integer | no |  |  |
| `visitorScore` | integer | no |  |  |
| `featured` | boolean | no |  |  |


### `GET` `/calendar/weeks/{week}/stats`

Get matchday statistics and results

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `week` | integer | yes | min=1 | Matchweek number. |

#### Outputs

**HTTP 200:** array of `MatchStats`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | no |  |  |
| `date` | string | no |  |  |
| `local` | MatchSide | no |  | Home or away side in matchweek stats. |
| `visitor` | MatchSide | no |  | Home or away side in matchweek stats. |
| `matchState` | integer | no |  |  |
| `localScore` | integer | no |  |  |
| `visitorScore` | integer | no |  |  |


### `GET` `/calendar/weeks/{week}/weather`

Get optional stadium forecasts for a matchday

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `week` | integer | yes | min=1, max=38 | LALIGA matchweek number (1–38). |

#### Outputs

**HTTP 200:** `WeekWeather`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `weekNumber` | integer | yes |  |  |
| `generatedAt` | string | yes |  |  |
| `matches` | array[FixtureWeather] | yes |  |  |

Full nested fields: [`WeekWeather`](#weekweather).


## Tag: `auto-market`

### `DELETE` `/auto-market/account`

Delete Account

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`AutoMarketResult`](#automarketresult).


### `GET` `/auto-market/leagues/{league_id}/executions`

List Executions

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |
| query | `limit` | integer | no | min=1, max=100 |  |

#### Outputs

**HTTP 200:** `AutoExecutionsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `executions` | array[AutoExecution] | yes |  |  |

Full nested fields: [`AutoExecutionsResponse`](#autoexecutionsresponse).


### `POST` `/auto-market/leagues/{league_id}/grant`

Renew Grant

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |

#### Outputs

**HTTP 200:** `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`AutoMarketResult`](#automarketresult).


### `GET` `/auto-market/leagues/{league_id}/rules`

List Rules

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |

#### Outputs

**HTTP 200:** `AutoRulesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `rules` | array[AutoRule] | yes |  |  |
| `status` | string | no |  |  |
| `checkedAt` | string | no |  |  |
| `grantExpiresAt` | string | no |  |  |
| `lastError` | string | no |  | Why the last check did not succeed: the step (grant, league or rules), the error category and the HTTP status, e.g. rules:fantasy_error:429. Null after a clean check. |
| `lastErrorAt` | string | no |  |  |

Full nested fields: [`AutoRulesResponse`](#autorulesresponse).


### `POST` `/auto-market/leagues/{league_id}/rules`

Arm Rule

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |
| body | `side` | string | yes |  |  |
| body | `target` | string | no |  |  |
| body | `playerId` | string | yes |  |  |
| body | `playerTeamId` | string | no |  |  |
| body | `triggerKind` | string | yes |  |  |
| body | `triggerPercent` | number | no |  |  |
| body | `triggerAmount` | integer | no |  |  |
| body | `priceMode` | string | no |  |  |
| body | `bidAmount` | integer | no |  |  |
| body | `maxSpend` | integer | no |  |  |
| body | `expiresAt` | string | no |  |  |
| body | `listNow` | boolean | no |  |  |
| body | `hoursBefore` | integer | no |  |  |

#### Outputs

**HTTP 200:** `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`AutoMarketResult`](#automarketresult).


### `PUT` `/auto-market/leagues/{league_id}/rules/{rule_id}`

Replace Rule

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |
| path | `rule_id` | integer | yes |  |  |
| body | `side` | string | yes |  |  |
| body | `target` | string | no |  |  |
| body | `playerId` | string | yes |  |  |
| body | `playerTeamId` | string | no |  |  |
| body | `triggerKind` | string | yes |  |  |
| body | `triggerPercent` | number | no |  |  |
| body | `triggerAmount` | integer | no |  |  |
| body | `priceMode` | string | no |  |  |
| body | `bidAmount` | integer | no |  |  |
| body | `maxSpend` | integer | no |  |  |
| body | `expiresAt` | string | no |  |  |
| body | `listNow` | boolean | no |  |  |
| body | `hoursBefore` | integer | no |  |  |

#### Outputs

**HTTP 200:** `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`AutoMarketResult`](#automarketresult).


### `DELETE` `/auto-market/leagues/{league_id}/rules/{rule_id}`

Cancel Rule

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |
| path | `rule_id` | integer | yes |  |  |

#### Outputs

**HTTP 200:** `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`AutoMarketResult`](#automarketresult).


## Tag: `buyout`

LaLiga Fantasy buyout clauses and player shielding. Thin authenticated proxies of competition league buyout resources.

### `POST` `/buyout/leagues/{league_id}/player-teams/{player_team_id}/increase`

Set or increase a buyout clause

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `player_team_id` | string | yes |  | Squad-entry id (``playerTeamId``), not master ``playerId``. |
| body | `buyoutClause` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `BuyoutMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `message` | string | no |  |  |

Full nested fields: [`BuyoutMutationResult`](#buyoutmutationresult).


### `POST` `/buyout/leagues/{league_id}/player-teams/{player_team_id}/pay`

Pay a buyout clause

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `player_team_id` | string | yes |  | Squad-entry id (``playerTeamId``), not master ``playerId``. |
| body | `buyoutClauseToPay` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `BuyoutMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `message` | string | no |  |  |

Full nested fields: [`BuyoutMutationResult`](#buyoutmutationresult).


### `GET` `/buyout/leagues/{league_id}/player-teams/{player_team_id}/shield`

Check shield status for a squad entry

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `player_team_id` | string | yes |  | Squad-entry id (``playerTeamId``), not master ``playerId``. |

#### Outputs

**HTTP 200:** `ShieldStatus`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `isShielded` | boolean | no |  |  |

Full nested fields: [`ShieldStatus`](#shieldstatus).


### `PUT` `/buyout/leagues/{league_id}/shield`

Activate shielding for a squad entry

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| body | `playerId` | string \| integer | yes |  |  |
| body | `rewardedAdType` | string | yes |  |  |
| body | `rewardedAd` | integer | yes |  |  |

#### Outputs

**HTTP 200:** `BuyoutMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `message` | string | no |  |  |

Full nested fields: [`BuyoutMutationResult`](#buyoutmutationresult).


## Tag: `clubs`

Real LaLiga club dossiers. Internal JWT; no LaLiga bearer. Roster and LaLiga results are public Fantasy reads. Predicted XI, injuries, and news come from the scraping service.

### `GET` `/clubs`

List current LaLiga clubs

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `ClubIndex`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `clubs` | array[ClubSummary] | yes |  |  |

Full nested fields: [`ClubIndex`](#clubindex).


### `GET` `/clubs/{club_id}`

Read one real-club dossier

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `club_id` | integer | yes | min=1 |  |

#### Outputs

**HTTP 200:** `ClubDossier`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `club` | ClubSummary | yes |  | One current club in the index. |
| `roster` | RosterSection | no |  | Squad table, totals, and the three MVP ids. |
| `performance` | PerformanceSection | no |  | LaLiga record plus other competitions published on the club page. |
| `prediction` | PredictionSection | no |  | FutbolFantasy forecast. It is not the lineup saved in Fantasy. |
| `injuries` | InjuriesSection | no |  | Current injuries. ``published`` is false when the page has no injury block. |
| `news` | NewsSection | no |  | Every club changelog event the source publishes (about the last week), newest first. |
| `segmentErrors` | array[ClubSegmentError] | no |  |  |

Full nested fields: [`ClubDossier`](#clubdossier).


### `GET` `/clubs/{club_id}/roster-stats`

Read LaLiga season totals for one club's squad

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `club_id` | integer | yes | min=1 |  |

#### Outputs

**HTTP 200:** `RosterStats`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `clubId` | integer | yes |  |  |
| `season` | string | yes |  |  |
| `scope` | string | no |  |  |
| `source` | string | no |  |  |
| `players` | array[RosterStatsPlayer] | yes |  |  |
| `totals` | RosterStatLine | yes |  | Event counts for one footballer. Missing counts stay null. |
| `coverage` | RosterStatsCoverage | yes |  | How many squad pages were read for the season totals. |

Full nested fields: [`RosterStats`](#rosterstats).


## Tag: `lineup-builder`

Read-only lineup recommendations and conditional market-value projections.

### `POST` `/lineup-builder/leagues/{league_id}/build`

Build read-only lineup recommendations

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  |  |
| body | `sources` | array[string] | no |  |  |
| body | `mandatory_player_ids` | array[string] | no |  |  |
| body | `formations` | array[string] | no |  |  |
| body | `allow_buying` | boolean | no |  |  |
| body | `allow_selling` | boolean | no |  |  |
| body | `include_trading_purchases` | boolean | no |  |  |
| body | `require_nonnegative_cash` | boolean | no |  |  |
| body | `allow_immediate_sale` | boolean | no |  |  |
| body | `bid_strategy` | string | no |  |  |
| body | `min_bid_return` | number \| string | no |  |  |
| body | `max_candidates` | integer | no | min=1, max=20 |  |
| body | `explanation` | ExplanationPreferences | no |  |  |

#### Outputs

**HTTP 200:** `BuildResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `build_id` | string | yes |  |  |
| `rules_version` | string | no |  |  |
| `generated_at` | string | yes |  |  |
| `league_id` | string | yes |  |  |
| `team_id` | string | yes |  |  |
| `target` | TargetWeek | yes |  | Verified first kickoff; every transaction deadline derives from it. |
| `random_seed` | integer | yes |  |  |
| `search_complete` | boolean | yes |  |  |
| `search_limit_reason` | string | no |  |  |
| `evaluated_states` | integer | yes |  |  |
| `evaluated_players` | integer | yes |  |  |
| `candidates` | array[Candidate] | yes |  |  |
| `diagnostics` | array[BuilderDiagnostic] | yes |  |  |
| `explanation_status` | string | no |  |  |
| `explanations` | object | no |  |  |

Full nested fields: [`BuildResponse`](#buildresponse).


### `POST` `/lineup-builder/leagues/{league_id}/build/stream`

Stream read-only lineup build progress and result

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  |  |
| body | `sources` | array[string] | no |  |  |
| body | `mandatory_player_ids` | array[string] | no |  |  |
| body | `formations` | array[string] | no |  |  |
| body | `allow_buying` | boolean | no |  |  |
| body | `allow_selling` | boolean | no |  |  |
| body | `include_trading_purchases` | boolean | no |  |  |
| body | `require_nonnegative_cash` | boolean | no |  |  |
| body | `allow_immediate_sale` | boolean | no |  |  |
| body | `bid_strategy` | string | no |  |  |
| body | `min_bid_return` | number \| string | no |  |  |
| body | `max_candidates` | integer | no | min=1, max=20 |  |
| body | `explanation` | ExplanationPreferences | no |  |  |

#### Outputs

Media type: `application/x-ndjson`; one event per line.

**HTTP 200:** `BuildStreamEvent`



## Tag: `market`

LaLiga Fantasy league market, bids, listings, and offers. Thin authenticated proxies of competition league market resources.

### `GET` `/market/leagues/{league_id}`

Get current league market

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** `MarketSnapshot`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `marketPlayers` | array[MarketListing] | no |  |  |
| `userBids` | array[MarketBid] | no |  |  |

Full nested fields: [`MarketSnapshot`](#marketsnapshot).


### `POST` `/market/leagues/{league_id}/direct-offers`

Send a direct offer to another manager

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| body | `playerId` | string \| integer | yes |  |  |
| body | `money` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `GET` `/market/leagues/{league_id}/history`

Get league market history

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** array of `MarketHistoryEntry`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |


### `POST` `/market/leagues/{league_id}/immediate-sales`

Sell a player immediately at half market value

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| body | `playerId` | string \| integer | yes |  |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `POST` `/market/leagues/{league_id}/listings`

List a player for sale

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| body | `playerId` | string \| integer | yes |  |  |
| body | `salePrice` | integer | yes | >0, max=999999999 |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `GET` `/market/leagues/{league_id}/player-teams/{player_team_id}/offers`

Get offers on an owned squad entry

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `player_team_id` | string | yes |  | Squad-entry id (``playerTeamId``), not master ``playerId``. |

#### Outputs

**HTTP 200:** `PlayerTeamOffers`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `offers` | array[MarketOffer] | no |  |  |
| `bids` | array[MarketBid] | no |  |  |

Full nested fields: [`PlayerTeamOffers`](#playerteamoffers).


### `DELETE` `/market/leagues/{league_id}/{market_id}`

Withdraw a market listing

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `POST` `/market/leagues/{league_id}/{market_id}/bids`

Create a bid on a market listing

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| body | `money` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `PUT` `/market/leagues/{league_id}/{market_id}/bids/{bid_id}`

Modify a bid

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| path | `bid_id` | string | yes |  | Bid identifier. |
| body | `money` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `DELETE` `/market/leagues/{league_id}/{market_id}/bids/{bid_id}`

Cancel a bid

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| path | `bid_id` | string | yes |  | Bid identifier. |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `DELETE` `/market/leagues/{league_id}/{market_id}/offers/{offer_id}`

Cancel an offer

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| path | `offer_id` | string | yes |  | Offer identifier. |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `POST` `/market/leagues/{league_id}/{market_id}/offers/{offer_id}/accept`

Accept an offer on a listing

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| path | `offer_id` | string | yes |  | Offer identifier. |
| body | `offerMoney` | integer | yes | >0 |  |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


### `POST` `/market/leagues/{league_id}/{market_id}/offers/{offer_id}/reject`

Reject an offer on a listing

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |
| path | `market_id` | string | yes |  | Market listing identifier. |
| path | `offer_id` | string | yes |  | Offer identifier. |

#### Outputs

**HTTP 200:** `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

Full nested fields: [`MarketMutationResult`](#marketmutationresult).


## Tag: `player-stats`

Segmented player statistics (fixtures, market window, matches, profile). Requires an internal JWT; scraped segments call the private scraper.

### `GET` `/players/{player_id}/stats`

List the stats segments available for a player

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |

#### Outputs

**HTTP 200:** `PlayerStatsIndex`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player` | PlayerRef | yes |  |  |
| `season` | string | yes |  |  |
| `segments` | array[SegmentDescriptor] | no |  |  |
| `generated_at` | string | yes |  |  |

Full nested fields: [`PlayerStatsIndex`](#playerstatsindex).


### `GET` `/players/{player_id}/stats/detail`

Aggregate player stats segments in one response

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `last` | integer | no | min=1, max=60 |  |
| query | `competition` | array[Competition] | no |  |  |
| query | `preset` | MarketPreset | no |  |  |
| query | `from` | string | no |  |  |
| query | `to` | string | no |  |  |
| query | `limit` | integer | no | min=1, max=5 |  |
| query | `include_stats` | boolean | no |  |  |
| query | `include_weather` | boolean | no |  |  |
| query | `include` | array[string] | no |  |  |

#### Outputs

**HTTP 200:** `PlayerDetailResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | yes |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `fixtures` | PlayerFixtureStatsResponse | no |  |  |
| `market` | PlayerMarketResponse | no |  |  |
| `recent` | RecentMatchesResponse | no |  |  |
| `upcoming` | UpcomingMatchesResponse | no |  |  |
| `profile` | PlayerProfileResponse | no |  |  |
| `segment_errors` | array[SegmentError] | no |  |  |

Full nested fields: [`PlayerDetailResponse`](#playerdetailresponse).


### `GET` `/players/{player_id}/stats/fixtures`

Per-fixture statistics for a player

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `competition` | array[Competition] | no |  |  |
| query | `last` | integer | no | min=1, max=60 |  |

#### Outputs

**HTTP 200:** `PlayerFixtureStatsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `fixtures` | array[FixtureStatsRow] | no |  |  |

Full nested fields: [`PlayerFixtureStatsResponse`](#playerfixturestatsresponse).


### `GET` `/players/{player_id}/stats/market`

Market-value window and preset summaries

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `preset` | MarketPreset | no |  |  |
| query | `from` | string | no |  |  |
| query | `to` | string | no |  |  |

#### Outputs

**HTTP 200:** `PlayerMarketResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `window` | MarketWindow | yes |  |  |
| `presets` | array[MarketPresetSummary] | no |  |  |
| `current_value` | integer | no |  |  |
| `currency` | string | no |  |  |

Full nested fields: [`PlayerMarketResponse`](#playermarketresponse).


### `GET` `/players/{player_id}/stats/matches/recent`

Recent matches for a player

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `limit` | integer | no | min=1, max=5 |  |
| query | `include_stats` | boolean | no |  |  |

#### Outputs

**HTTP 200:** `RecentMatchesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `matches` | array[RecentMatch] | no |  |  |

Full nested fields: [`RecentMatchesResponse`](#recentmatchesresponse).


### `GET` `/players/{player_id}/stats/matches/upcoming`

Upcoming matches for a player

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `limit` | integer | no | min=1, max=5 |  |
| query | `include_weather` | boolean | no |  |  |

#### Outputs

**HTTP 200:** `UpcomingMatchesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `matches` | array[UpcomingMatch] | no |  |  |

Full nested fields: [`UpcomingMatchesResponse`](#upcomingmatchesresponse).


### `GET` `/players/{player_id}/stats/profile`

Global player profile from FutbolFantasy

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |

#### Outputs

**HTTP 200:** `PlayerProfileResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `birth_date` | string | no |  |  |
| `availability` | object | no |  |  |
| `injury_history_coverage` | string | no |  |  |
| `fantasy_season_total` | number | no |  |  |
| `fantasy_season_matches` | integer | no |  |  |
| `injury` | Injury | yes |  |  |
| `form` | FormStat | no |  | Published numeric form value or categorical arrow rating. |
| `start_probability` | StartProbability | yes |  |  |
| `injury_risk` | InjuryRiskInfo | yes |  |  |
| `injury_history` | array[InjuryHistoryEntry] | no |  |  |
| `max_profitable_bid` | MaxProfitableBid | yes |  |  |
| `hierarchy` | Hierarchy | yes |  |  |
| `news` | array[fantasy_api__schemas__player_stats__NewsItem] | no |  |  |
| `averages` | array[AveragePerMatch] | no |  |  |
| `source_url` | string | no |  |  |

Full nested fields: [`PlayerProfileResponse`](#playerprofileresponse).


### `GET` `/players/{player_id}/stats/radar`

Get independent role-specific player percentiles

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer id (`CatalogPlayer.id`). |
| query | `season` | string | yes |  |  |
| query | `profile` | string | no |  |  |
| query | `compare_player_id` | string | no |  |  |

#### Outputs

**HTTP 200:** `RadarResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `season` | string | yes |  |  |
| `available_seasons` | array[string] | yes |  |  |
| `status` | string | yes |  |  |
| `reason` | string | yes |  |  |
| `radars` | array[PlayerRadar] | yes |  |  |
| `coverage` | RadarCoverage | no |  | One accounted master ID in a published season, with safe product reason codes. |
| `default_profile` | string | no |  |  |
| `compatible_players` | array[RadarCandidate] | no |  |  |
| `comparison` | PlayerRadar | no |  | Ready-to-render radar; compatibility is assigned by the application service. |
| `comparison_reason` | string | no |  |  |

Full nested fields: [`RadarResponse`](#radarresponse).


## Tag: `players`

LaLiga Fantasy player catalog, market value, and league cards. Catalog and market value are public; league cards are authenticated.

### `GET` `/players`

List competition players

**Security:** none

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** array of `CatalogPlayer`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `nickname` | string | no |  |  |
| `name` | string | no |  |  |
| `slug` | string | no |  |  |
| `positionId` | integer | no |  |  |
| `teamId` | integer \| string | no |  |  |
| `team` | JsonObject-Output | no |  |  |
| `playerStatus` | string | no |  |  |
| `points` | integer | no |  |  |
| `averagePoints` | number \| integer | no |  |  |
| `weekPoints` | JsonValue-Output | no |  |  |
| `marketValue` | integer | no |  |  |
| `lastSeasonPoints` | integer | no |  |  |
| `images` | JsonObject-Output | no |  |  |
| `lastStats` | array[JsonValue-Output] | no |  |  |


### `GET` `/players/{player_id}/league/{league_id}`

Get player card contextualized to a league

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer identifier. |
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** `LeaguePlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerTeamId` | string | no |  |  |
| `buyoutClause` | integer | no |  |  |
| `buyoutClauseLockedEndTime` | string | no |  |  |
| `isShielded` | boolean | no |  |  |
| `managerId` | integer \| string | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `playerMarket` | PlayerMarket | no |  | Market listing for a player on a team. |
| `playerMaster` | PlayerMaster | no |  | Master player card. |

Full nested fields: [`LeaguePlayer`](#leagueplayer).


### `GET` `/players/{player_id}/market-value`

Get player market-value history

**Security:** none

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  | Master footballer identifier. |

#### Outputs

**HTTP 200:** array of `PlayerMarketValue`

Each item:

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `date` | string | no |  |  |
| `marketValue` | integer | no |  |  |


## Tag: `premium`

Premium league entitlements resolved from the caller's leagues, failing closed. Read fresh on every call; Fantasy enforces the rules.

### `GET` `/leagues/{league_id}/premium`

Get premium entitlements for a league

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes |  | Fantasy league identifier. |

#### Outputs

**HTTP 200:** `PremiumEntitlementsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `league_id` | string | yes |  |  |
| `premium` | boolean | yes |  |  |
| `modules` | PremiumModuleFlags | yes |  | Whether each premium module is available; ``False`` also covers unknown upstream. |
| `formations` | array[string] | yes |  |  |
| `loan` | PremiumLoanTerms | no |  | Loan settings as Fantasy reports them; ``None`` means upstream omitted the value. |
| `ideal` | PremiumIdealTerms | no |  | Ideal XI settings as Fantasy reports them. |

Full nested fields: [`PremiumEntitlementsResponse`](#premiumentitlementsresponse).


## Tag: `scouting`

User-owned favorites, per-league watches and persistent alerts.

### `DELETE` `/scouting/account`

Delete Account

**Security:** HTTP Bearer (internal JWT)

#### Inputs

No path, query, or body parameters.

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `GET` `/scouting/favorites`

Favorites

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| query | `league_id` | string | no |  |  |

#### Outputs

**HTTP 200:** `FavoritesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `favorites` | array[Favorite] | yes |  |  |
| `status` | string | no |  |  |
| `checkedAt` | string | no |  |  |

Full nested fields: [`FavoritesResponse`](#favoritesresponse).


### `POST` `/scouting/favorites/import`

Import Favorites

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| body | `playerIds` | array[string] | yes |  |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `PUT` `/scouting/favorites/{player_id}`

Add Favorite

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `DELETE` `/scouting/favorites/{player_id}`

Remove Favorite

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `player_id` | string | yes |  |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `POST` `/scouting/leagues/{league_id}/refresh`

Refresh

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `PUT` `/scouting/leagues/{league_id}/watches/{player_id}`

Set Watch

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `league_id` | string | yes | minLength=1 |  |
| path | `player_id` | string | yes |  |  |
| body | `marketAlert` | boolean | yes |  |  |
| body | `clauseAlert` | boolean | yes |  |  |
| body | `leadHours` | integer | no |  |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


### `GET` `/scouting/notifications`

Notifications

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| query | `league_id` | string | no |  |  |
| query | `cursor` | integer | no |  |  |
| query | `limit` | integer | no | min=1, max=100 |  |

#### Outputs

**HTTP 200:** `InboxResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `notifications` | array[ScoutingNotification] | yes |  |  |
| `unreadCount` | integer | yes |  |  |
| `nextCursor` | string | no |  |  |

Full nested fields: [`InboxResponse`](#inboxresponse).


### `PUT` `/scouting/notifications/{notification_id}/read`

Mark Read

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `notification_id` | integer | yes |  |  |

#### Outputs

**HTTP 200:** `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

Full nested fields: [`ScoutingResult`](#scoutingresult).


## Tag: `standings`

Real LALIGA club classification. Internal JWT; no LaLiga pairing. Provider-key integration with hourly completed tables; live mode is unavailable.

### `GET` `/competitions/{competition_id}/standings`

Get real LALIGA club standings

**Security:** HTTP Bearer (internal JWT)

#### Inputs

| Source | Name | Type | Required | Constraints | Description |
|--------|------|------|----------|-------------|-------------|
| path | `competition_id` | integer | yes | min=1 | Application competition id; LALIGA is 1. |
| query | `season` | integer | no |  |  |
| query | `mode` | string | no |  |  |

#### Outputs

**HTTP 200:** `CompetitionStandings`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `competition` | StandingCompetition | yes |  | Application competition identity. |
| `season` | integer | yes | min=2000, max=2100 |  |
| `mode` | string | yes |  |  |
| `rows` | array[ClubStanding] | yes |  |  |
| `source` | string | yes |  |  |
| `fetchedAt` | string | yes |  |  |
| `sourceUpdatedAt` | string | yes |  |  |
| `generatedAt` | string | yes |  |  |
| `cached` | boolean | yes |  |  |
| `isProvisional` | boolean | yes |  |  |
| `liveAvailable` | boolean | no |  |  |

Full nested fields: [`CompetitionStandings`](#competitionstandings).


## Component schemas

Nested models referenced by the operations above. All Fantasy proxy models use `extra: allow` in Pydantic — additional upstream fields may appear at runtime without being listed here.

### `AcceptOfferWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `offerMoney` | integer | yes | >0 |  |

### `ActivityItem`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `activityTypeId` | integer | no |  |  |
| `amount` | integer | no |  |  |
| `createdAt` | string | no |  |  |
| `playerMasterId` | integer | no |  |  |
| `user1Id` | integer | no |  |  |
| `user2Id` | integer | no |  |  |
| `weekNumber` | integer | no |  |  |
| `msg` | string | no |  |  |
| `message` | string | no |  |  |
| `description` | string | no |  |  |

### `AutoExecution`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | yes |  |  |
| `ruleId` | integer | yes |  |  |
| `action` | string | yes |  |  |
| `amount` | integer | no |  |  |
| `outcome` | string | yes |  |  |
| `reason` | string | no |  |  |
| `createdAt` | string | yes |  |  |

### `AutoExecutionsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `executions` | array[AutoExecution] | yes |  |  |

### `AutoMarketResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

### `AutoRule`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | yes |  |  |
| `leagueId` | string | yes |  |  |
| `side` | string | yes |  |  |
| `target` | string | yes |  |  |
| `playerId` | string | yes |  |  |
| `playerTeamId` | string | no |  |  |
| `playerName` | string | yes |  |  |
| `triggerKind` | string | yes |  |  |
| `triggerPercent` | number | no |  |  |
| `triggerAmount` | integer | no |  |  |
| `baselineValue` | integer | yes |  |  |
| `thresholdAmount` | integer | yes |  |  |
| `priceMode` | string | yes |  |  |
| `bidAmount` | integer | no |  |  |
| `maxSpend` | integer | no |  |  |
| `listNow` | boolean | no |  |  |
| `hoursBefore` | integer | no |  |  |
| `state` | string | yes |  |  |
| `armedAt` | string | yes |  |  |
| `expiresAt` | string | no |  |  |
| `listedPrice` | integer | no |  |  |
| `acceptFloor` | integer | no |  |  |
| `listedAt` | string | no |  |  |
| `lastExecution` | AutoExecution | no |  | One attempted market write; upstream bodies are never stored. |

### `AutoRuleWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `side` | string | yes |  |  |
| `target` | string | no |  |  |
| `playerId` | string | yes |  |  |
| `playerTeamId` | string | no |  |  |
| `triggerKind` | string | yes |  |  |
| `triggerPercent` | number | no |  |  |
| `triggerAmount` | integer | no |  |  |
| `priceMode` | string | no |  |  |
| `bidAmount` | integer | no |  |  |
| `maxSpend` | integer | no |  |  |
| `expiresAt` | string | no |  |  |
| `listNow` | boolean | no |  |  |
| `hoursBefore` | integer | no |  |  |

### `AutoRulesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `rules` | array[AutoRule] | yes |  |  |
| `status` | string | no |  |  |
| `checkedAt` | string | no |  |  |
| `grantExpiresAt` | string | no |  |  |
| `lastError` | string | no |  | Why the last check did not succeed: the step (grant, league or rules), the error category and the HTTP status, e.g. rules:fantasy_error:429. Null after a clean check. |
| `lastErrorAt` | string | no |  |  |

### `AveragePerMatch`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `code` | string | yes |  |  |
| `label` | string | yes |  |  |
| `value` | number | no |  |  |

### `BidSuggestion`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `strategy` | string | yes |  |  |
| `amount` | integer | yes | min=0 |  |
| `default_bid` | integer | yes | min=0 |  |
| `competing_bids` | integer | yes | min=0 |  |
| `mpb` | integer | no |  |  |
| `return_rate` | string | no |  |  |
| `min_return` | string | no |  |  |
| `status` | string | yes |  |  |

### `BidWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `money` | integer | yes | >0 |  |

### `BuildErrorEvent`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `type` | string | no |  |  |
| `status` | integer | yes | min=400, max=599 |  |
| `error` | string | yes |  |  |
| `diagnostics` | array[BuilderDiagnostic] | no |  |  |

### `BuildFailure`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `error` | string | yes |  |  |
| `detail` | string | yes |  |  |
| `diagnostics` | array[BuilderDiagnostic] | no |  |  |

### `BuildPreferences`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `sources` | array[string] | no |  |  |
| `mandatory_player_ids` | array[string] | no |  |  |
| `formations` | array[string] | no |  |  |
| `allow_buying` | boolean | no |  |  |
| `allow_selling` | boolean | no |  |  |
| `include_trading_purchases` | boolean | no |  |  |
| `require_nonnegative_cash` | boolean | no |  |  |
| `allow_immediate_sale` | boolean | no |  |  |
| `bid_strategy` | string | no |  |  |
| `min_bid_return` | number \| string | no |  |  |
| `max_candidates` | integer | no | min=1, max=20 |  |
| `explanation` | ExplanationPreferences | no |  | Optional prose settings; credentials and model remain server-owned. |

### `BuildProgress`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `stage` | string | yes |  |  |
| `percent` | integer | yes | min=0, max=100 |  |
| `completed_players` | integer | no | min=0 |  |
| `total_players` | integer | no | min=0 |  |

### `BuildProgressEvent`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `type` | string | no |  |  |
| `progress` | BuildProgress | yes |  | Stage-weighted work estimate; player counts measure finished evaluations. |

### `BuildResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `build_id` | string | yes |  |  |
| `rules_version` | string | no |  |  |
| `generated_at` | string | yes |  |  |
| `league_id` | string | yes |  |  |
| `team_id` | string | yes |  |  |
| `target` | TargetWeek | yes |  | Verified first kickoff; every transaction deadline derives from it. |
| `random_seed` | integer | yes |  |  |
| `search_complete` | boolean | yes |  |  |
| `search_limit_reason` | string | no |  |  |
| `evaluated_states` | integer | yes |  |  |
| `evaluated_players` | integer | yes |  |  |
| `candidates` | array[Candidate] | yes |  |  |
| `diagnostics` | array[BuilderDiagnostic] | yes |  |  |
| `explanation_status` | string | no |  |  |
| `explanations` | object | no |  |  |

### `BuildResultEvent`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `type` | string | no |  |  |
| `result` | BuildResponse | yes |  | Replayable recommendations and truthful bounded-search status. |

### `BuildStreamEvent`

Type: `any`

### `BuilderDiagnostic`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `code` | string | yes |  |  |
| `player_id` | string | no |  |  |

### `BuyoutMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `message` | string | no |  |  |

### `CalendarWeather`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `snapshot` | WeatherSnapshot | no |  |  |
| `reason` | string | no |  |  |
| `venue` | Venue | no |  |  |

### `Candidate`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `candidate_id` | string | yes |  |  |
| `formation` | string | yes |  |  |
| `resource_group` | string | yes |  |  |
| `starters` | array[ScoredPlayer] | yes |  |  |
| `total_lineup_score` | string | yes |  |  |
| `tie_break` | number | yes |  |  |
| `trading_plan` | TradePlan | yes |  | Whole execution-time squad projection, including retained bench. |

### `CatalogPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `nickname` | string | no |  |  |
| `name` | string | no |  |  |
| `slug` | string | no |  |  |
| `positionId` | integer | no |  |  |
| `teamId` | integer \| string | no |  |  |
| `team` | JsonObject-Output | no |  |  |
| `playerStatus` | string | no |  |  |
| `points` | integer | no |  |  |
| `averagePoints` | number \| integer | no |  |  |
| `weekPoints` | JsonValue-Output | no |  |  |
| `marketValue` | integer | no |  |  |
| `lastSeasonPoints` | integer | no |  |  |
| `images` | JsonObject-Output | no |  |  |
| `lastStats` | array[JsonValue-Output] | no |  |  |

### `ClubDossier`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `club` | ClubSummary | yes |  | One current club in the index. |
| `roster` | RosterSection | no |  | Squad table, totals, and the three MVP ids. |
| `performance` | PerformanceSection | no |  | LaLiga record plus other competitions published on the club page. |
| `prediction` | PredictionSection | no |  | FutbolFantasy forecast. It is not the lineup saved in Fantasy. |
| `injuries` | InjuriesSection | no |  | Current injuries. ``published`` is false when the page has no injury block. |
| `news` | NewsSection | no |  | Every club changelog event the source publishes (about the last week), newest first. |
| `segmentErrors` | array[ClubSegmentError] | no |  |  |

### `ClubIndex`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `clubs` | array[ClubSummary] | yes |  |  |

### `ClubMatch`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `matchId` | string | yes |  |  |
| `competition` | string | yes |  |  |
| `group` | string | yes |  |  |
| `home` | string | yes |  |  |
| `away` | string | yes |  |  |
| `homeBadge` | string | no |  |  |
| `awayBadge` | string | no |  |  |
| `kickoff` | string | no |  |  |
| `kickoffText` | string | no |  |  |
| `roundLabel` | string | no |  |  |
| `regulationHome` | integer | no |  |  |
| `regulationAway` | integer | no |  |  |
| `finalHome` | integer | no |  |  |
| `finalAway` | integer | no |  |  |
| `outcome` | string | no |  |  |
| `venue` | string | no |  |  |
| `scheduled` | boolean | no |  |  |

### `ClubSegmentError`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `segment` | string | yes |  |  |
| `code` | string | yes |  |  |
| `detail` | string | yes |  |  |

### `ClubStanding`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `team` | StandingClub | yes |  | Real Fantasy club identity, never a manager's team id. |
| `position` | integer | yes | min=1 |  |
| `points` | integer | yes |  |  |
| `played` | integer | yes | min=0 |  |
| `won` | integer | yes | min=0 |  |
| `drawn` | integer | yes | min=0 |  |
| `lost` | integer | yes | min=0 |  |
| `goalsFor` | integer | yes | min=0 |  |
| `goalsAgainst` | integer | yes | min=0 |  |
| `goalDifference` | integer | yes |  |  |
| `last5Matches` | array[StandingMatch] | yes |  |  |

### `ClubSummary`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `clubId` | integer | yes |  |  |
| `name` | string | yes |  |  |
| `shortName` | string | no |  |  |
| `badgeUrl` | string | no |  |  |
| `slug` | string | no |  |  |

### `ClubTeam`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `name` | string | no |  |  |
| `slug` | string | no |  |  |
| `assets` | string | no |  |  |
| `badgeColor` | string | no |  |  |
| `badgeWhite` | string | no |  |  |

### `Competition`

Type: `string`

### `CompetitionStandings`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `competition` | StandingCompetition | yes |  | Application competition identity. |
| `season` | integer | yes | min=2000, max=2100 |  |
| `mode` | string | yes |  |  |
| `rows` | array[ClubStanding] | yes |  |  |
| `source` | string | yes |  |  |
| `fetchedAt` | string | yes |  |  |
| `sourceUpdatedAt` | string | yes |  |  |
| `generatedAt` | string | yes |  |  |
| `cached` | boolean | yes |  |  |
| `isProvisional` | boolean | yes |  |  |
| `liveAvailable` | boolean | no |  |  |

### `Criterion`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `rule_id` | string | yes |  |  |
| `source` | string | yes |  |  |
| `observed` | string | yes |  |  |
| `lineup` | string | no |  |  |
| `trading` | string | no |  |  |
| `lineup_lower` | string | no |  |  |
| `lineup_upper` | string | no |  |  |
| `trading_lower` | string | no |  |  |
| `trading_upper` | string | no |  |  |

### `CurrentWeek`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `isLive` | boolean | no |  |  |
| `nextWeek` | integer | no |  |  |
| `previousWeek` | integer | no |  |  |
| `weekNumber` | integer | no |  |  |
| `openingWeekDate` | string | no |  |  |
| `closingWeekDate` | string | no |  |  |

### `DirectOfferWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string \| integer | yes |  |  |
| `money` | integer | yes | >0 |  |

### `ErrorResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `error` | string | yes |  |  |
| `detail` | string | yes |  |  |

### `ExplanationPreferences`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `enabled` | boolean | no |  |  |
| `reasoning_effort` | string | no |  |  |

### `FantasyLeague`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `access` | string | no |  |  |
| `type` | LeagueType | no |  | Fantasy league type metadata. |
| `managersNumber` | integer | no |  |  |
| `name` | string | no |  |  |
| `config` | LeagueConfig | no |  | League configuration. |
| `isDuplicated` | boolean | no |  |  |
| `isSecondRound` | boolean | no |  |  |
| `description` | string | no |  |  |
| `premium` | boolean | no |  |  |
| `team` | LeagueTeamSummary | no |  | Caller's team summary embedded in a league object. |

### `Favorite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string | yes |  |  |
| `createdAt` | string | yes |  |  |
| `watch` | WatchWrite | no |  | Full replacement of a player's alert preferences in one league. |
| `observation` | Observation | no |  | Last successful read; unknown protection data never implies availability. |

### `FavoritesImport`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerIds` | array[string] | yes |  |  |

### `FavoritesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `favorites` | array[Favorite] | yes |  |  |
| `status` | string | no |  |  |
| `checkedAt` | string | no |  |  |

### `Fixture`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `matchDate` | string | no |  |  |
| `date` | string | no |  |  |
| `time` | string | no |  |  |
| `localId` | integer | no |  |  |
| `visitorId` | integer | no |  |  |
| `matchState` | integer | no |  |  |
| `localScore` | integer | no |  |  |
| `visitorScore` | integer | no |  |  |
| `featured` | boolean | no |  |  |

### `FixtureRef`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `home_badge` | string | no |  |  |
| `away_badge` | string | no |  |  |
| `opponent_badge` | string | no |  |  |
| `competition_badge` | string | no |  |  |
| `date` | string | no |  |  |
| `competition` | Competition | yes |  |  |
| `competition_label` | string | no |  |  |
| `matchweek` | integer | no |  |  |
| `home_team` | string | no |  |  |
| `away_team` | string | no |  |  |
| `is_home` | boolean | no |  |  |
| `opponent` | string | no |  |  |
| `home_score` | integer | no |  |  |
| `away_score` | integer | no |  |  |
| `result` | MatchResult | no |  |  |

### `FixtureStats`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `minutes_played` | StatValue | no |  |  |
| `goals` | StatValue | no |  |  |
| `assists` | StatValue | no |  |  |
| `big_chances_created` | StatValue | no |  |  |
| `balls_into_box` | StatValue | no |  |  |
| `penalties_committed` | StatValue | no |  |  |
| `penalties_won` | StatValue | no |  |  |
| `penalties_saved` | StatValue | no |  |  |
| `saves` | StatValue | no |  |  |
| `clearances` | StatValue | no |  |  |
| `penalties_missed` | StatValue | no |  |  |
| `own_goals` | StatValue | no |  |  |
| `goals_conceded` | StatValue | no |  |  |
| `yellow_cards` | StatValue | no |  |  |
| `red_card` | StatValue | no |  |  |
| `shots` | StatValue | no |  |  |
| `successful_dribbles` | StatValue | no |  |  |
| `recoveries` | StatValue | no |  |  |
| `balls_lost` | StatValue | no |  |  |
| `dazn_points` | StatValue | no |  |  |

### `FixtureStatsRow`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `fixture` | FixtureRef | yes |  |  |
| `minutes_played` | integer | no |  |  |
| `fantasy_points_total` | integer | no |  |  |
| `stats` | FixtureStats | yes |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |

### `FixtureWeather`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `fixtureId` | string | yes |  |  |
| `localId` | integer | no |  |  |
| `visitorId` | integer | no |  |  |
| `kickoff` | string | no |  |  |
| `weather` | CalendarWeather | yes |  | Optional kickoff forecast, never an observation of live or past weather. |
| `fetchedAt` | string | no |  |  |

### `FormStat`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `value` | number | no |  |  |
| `rating` | string | no |  |  |
| `visual_only` | boolean | no |  |  |

### `HealthResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `status` | string | yes |  |  |

### `Hierarchy`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `label` | string | no |  |  |
| `rank` | integer | no |  |  |

### `IdealPremiumConfig`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `reward` | integer | no |  |  |

### `ImmediateSaleWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string \| integer | yes |  |  |

### `InboxResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `notifications` | array[ScoutingNotification] | yes |  |  |
| `unreadCount` | integer | yes |  |  |
| `nextCursor` | string | no |  |  |

### `IncreaseBuyoutWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `buyoutClause` | integer | yes | >0 |  |

### `InjuriesSection`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `published` | boolean | yes |  |  |
| `items` | array[InjuryItem] | yes |  |  |

### `Injury`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `active` | boolean | no |  |  |
| `diagnosis` | string | no |  |  |
| `since` | string | no |  |  |
| `expected_return` | string | no |  |  |
| `availability_text` | string | no |  |  |
| `fantasy_status` | string | no |  |  |

### `InjuryHistoryEntry`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `start` | string | no |  |  |
| `end` | string | no |  |  |
| `ongoing` | boolean | no |  |  |
| `diagnosis` | string | no |  |  |
| `duration_days` | integer | no |  |  |

### `InjuryItem`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `profileUrl` | string | no |  |  |
| `photoUrl` | string | no |  |  |
| `diagnosis` | string | no |  |  |
| `startedOn` | string | no |  |  |
| `expectedReturn` | string | no |  |  |
| `status` | string | no |  |  |
| `reportUrl` | string | no |  |  |

### `InjuryRisk`

Type: `string`

### `InjuryRiskInfo`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `level` | InjuryRisk | yes |  |  |
| `raw` | string | no |  |  |

### `JsonObject-Input`

Type: `object`

### `JsonObject-Output`

Type: `object`

### `JsonValue-Input`

Type: `string`

### `JsonValue-Output`

Type: `string`

### `LaligaCredentialProbeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `user_id` | string | yes |  |  |
| `has_bearer` | boolean | yes |  |  |
| `expires_at` | integer | yes |  |  |

### `LeagueConfig`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `features` | LeagueFeatures | no |  | League feature flags. |
| `premiumFeatures` | PremiumFeatures | no |  | Premium feature toggles. |
| `premiumConfigurations` | PremiumConfigurations | no |  | Premium configuration block. |

### `LeagueFeatures`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `buyoutClause` | boolean | no |  |  |

### `LeaguePlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerTeamId` | string | no |  |  |
| `buyoutClause` | integer | no |  |  |
| `buyoutClauseLockedEndTime` | string | no |  |  |
| `isShielded` | boolean | no |  |  |
| `managerId` | integer \| string | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `playerMarket` | PlayerMarket | no |  | Market listing for a player on a team. |
| `playerMaster` | PlayerMaster | no |  | Master player card. |

### `LeagueTeam`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `managerId` | integer | no |  |  |
| `banned` | boolean | no |  |  |
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `fixturePoints` | integer | no |  |  |
| `startingWeek` | string | no |  |  |
| `teamMoney` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `teamValue` | integer | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `players` | array[SquadPlayer] | no |  |  |
| `loanedPlayers` | array[JsonValue-Output] | no |  |  |

### `LeagueTeamSummary`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer \| string | no |  |  |
| `money` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `playersNumber` | integer | no |  |  |
| `teamValue` | integer | no |  |  |
| `canPunctuate` | boolean | no |  |  |
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `isAdmin` | boolean | no |  |  |
| `manager` | Manager | no |  | Manager identity. |

### `LeagueType`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `canBeDuplicated` | boolean | no |  |  |
| `sponsorId` | integer | no |  |  |
| `prizeInformation` | PrizeInformation | no |  | League prize copy. |

### `LeaguesProbeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | yes |  |  |
| `league_count` | integer | yes | min=0 |  |
| `league_ids` | array[string \| integer] | no |  |  |

### `LineupFormation`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `goalkeeper` | array[JsonValue-Output] | no |  |  |
| `defender` | array[JsonValue-Output] | no |  |  |
| `midfield` | array[JsonValue-Output] | no |  |  |
| `striker` | array[JsonValue-Output] | no |  |  |
| `coach` | array[JsonValue-Output] | no |  |  |
| `captain` | string \| integer | no |  |  |
| `bench` | object | no |  |  |
| `tacticalFormation` | array[integer] | no |  |  |

### `LineupWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `goalkeeper` | string \| integer | yes |  |  |
| `defender` | array[string \| integer] | yes |  |  |
| `midfield` | array[string \| integer] | yes |  |  |
| `striker` | array[string \| integer] | yes |  |  |
| `tactical_formation` | array[integer] | yes |  |  |
| `coach` | string \| integer | no |  |  |
| `captain` | string \| integer | no |  |  |
| `bench` | JsonObject-Input | no |  |  |

### `ListingSuggestion`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player_team_id` | string | yes |  |  |
| `suggested_price` | integer | yes | min=0 |  |
| `reason` | string | yes |  |  |

### `ListingWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string \| integer | yes |  |  |
| `salePrice` | integer | yes | >0, max=999999999 |  |

### `LoanPremiumConfig`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `duration` | integer | no |  |  |
| `maxLoans` | integer | no |  |  |
| `enableConclude` | boolean | no |  |  |
| `minPercentage` | number | no |  |  |

### `Manager`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `managerName` | string | no |  |  |
| `avatar` | string | no |  |  |
| `profileImage` | string | no |  |  |

### `MarketBid`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `money` | integer | no |  |  |
| `status` | string | no |  |  |
| `createdAt` | string | no |  |  |
| `updatedAt` | string | no |  |  |

### `MarketExtreme`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `date` | string | yes |  |  |
| `value` | integer | yes |  |  |

### `MarketHistoryEntry`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |

### `MarketListing`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `leagueId` | string \| integer | no |  |  |
| `leagueType` | string \| integer | no |  |  |
| `directOffer` | boolean | no |  |  |
| `discr` | string | no |  |  |
| `expirationDate` | string | no |  |  |
| `numberOfBids` | integer | no |  |  |
| `numberOfOffers` | integer | no |  |  |
| `bid` | MarketBid | no |  | Bid or offer row nested in a market response. |
| `playerMaster` | PlayerMaster | no |  | Master player card. |

### `MarketMutationResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |
| `id` | string \| integer | no |  |  |
| `status` | string | no |  |  |
| `message` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `bidId` | string \| integer | no |  |  |
| `offerId` | string \| integer | no |  |  |
| `sold` | boolean | no |  |  |

### `MarketOffer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `money` | integer | no |  |  |
| `status` | string | no |  |  |
| `bidderId` | string \| integer | no |  |  |
| `bidderName` | string | no |  |  |
| `marketId` | string \| integer | no |  |  |
| `expirationDate` | string | no |  |  |
| `createdAt` | string | no |  |  |
| `updatedAt` | string | no |  |  |
| `isFromMarket` | boolean | no |  |  |

### `MarketPreset`

Type: `string`

### `MarketPresetSummary`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `preset` | MarketPreset | yes |  |  |
| `from` | string | yes |  |  |
| `to` | string | yes |  |  |
| `start_value` | integer | no |  |  |
| `end_value` | integer | no |  |  |
| `delta_abs` | integer | no |  |  |
| `delta_rel` | number | no |  |  |

### `MarketSeriesPoint`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `date` | string | yes |  |  |
| `value` | integer | yes |  |  |
| `delta_abs` | integer | no |  |  |
| `delta_rel` | number | no |  |  |
| `filled` | boolean | no |  |  |

### `MarketSnapshot`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `marketPlayers` | array[MarketListing] | no |  |  |
| `userBids` | array[MarketBid] | no |  |  |

### `MarketWindow`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `preset` | MarketPreset | no |  |  |
| `from` | string | yes |  |  |
| `to` | string | yes |  |  |
| `days` | integer | yes |  |  |
| `start_value` | integer | no |  |  |
| `end_value` | integer | no |  |  |
| `delta_abs` | integer | no |  |  |
| `delta_rel` | number | no |  |  |
| `min` | MarketExtreme | no |  |  |
| `max` | MarketExtreme | no |  |  |
| `series` | array[MarketSeriesPoint] | no |  |  |

### `MatchPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | no |  |  |
| `images` | JsonObject-Output | no |  |  |
| `name` | string | no |  |  |
| `nickname` | string | no |  |  |
| `positionId` | integer | no |  |  |
| `teamId` | integer | no |  |  |
| `weekPoints` | integer | no |  |  |

### `MatchResult`

Type: `string`

### `MatchSide`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | no |  |  |
| `badgeColor` | string | no |  |  |
| `mainName` | string | no |  |  |
| `players` | array[MatchPlayer] | no |  |  |

### `MatchStats`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | no |  |  |
| `date` | string | no |  |  |
| `local` | MatchSide | no |  | Home or away side in matchweek stats. |
| `visitor` | MatchSide | no |  | Home or away side in matchweek stats. |
| `matchState` | integer | no |  |  |
| `localScore` | integer | no |  |  |
| `visitorScore` | integer | no |  |  |

### `MatchWeather`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `snapshot` | WeatherSnapshot | no |  |  |
| `reason` | WeatherReason | no |  |  |
| `venue` | Venue | no |  |  |

### `MaxProfitableBid`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `amount` | integer | no |  |  |
| `profitable` | boolean | no |  |  |
| `raw` | string | no |  |  |

### `MeResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `user_id` | string | yes |  |  |
| `email` | string | no |  |  |
| `name` | string | no |  |  |

### `MinutesPlayed`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `minutes` | integer | no |  |  |
| `started` | boolean | no |  |  |
| `note` | string | no |  |  |

### `NewsSection`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `items` | array[fantasy_api__schemas__clubs__NewsItem] | yes |  |  |

### `Observation`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `listings` | array[string] | no |  |  |
| `ownerId` | string | no |  |  |
| `ownerName` | string | no |  |  |
| `playerTeamId` | string | no |  |  |
| `unlockAt` | string | no |  |  |
| `shielded` | boolean | no |  |  |
| `clause` | integer | no |  |  |
| `clauseEnabled` | boolean | no |  |  |
| `rival` | boolean | no |  |  |
| `available` | boolean | no |  |  |
| `checkedAt` | string | yes |  |  |
| `cycle` | string | no |  |  |
| `episode` | string | no |  |  |

### `PayBuyoutWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `buyoutClauseToPay` | integer | yes | >0 |  |

### `PerformanceSection`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `matches` | array[ClubMatch] | yes |  |  |
| `nextMatchId` | string | no |  |  |

### `PlayerDetailResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | yes |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `fixtures` | PlayerFixtureStatsResponse | no |  |  |
| `market` | PlayerMarketResponse | no |  |  |
| `recent` | RecentMatchesResponse | no |  |  |
| `upcoming` | UpcomingMatchesResponse | no |  |  |
| `profile` | PlayerProfileResponse | no |  |  |
| `segment_errors` | array[SegmentError] | no |  |  |

### `PlayerFixtureStatsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `fixtures` | array[FixtureStatsRow] | no |  |  |

### `PlayerMarket`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `salePrice` | integer | no |  |  |
| `expirationDate` | string | no |  |  |
| `numberOfOffers` | integer | no |  |  |
| `directOffer` | boolean | no |  |  |

### `PlayerMarketResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `window` | MarketWindow | yes |  |  |
| `presets` | array[MarketPresetSummary] | no |  |  |
| `current_value` | integer | no |  |  |
| `currency` | string | no |  |  |

### `PlayerMarketValue`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `date` | string | no |  |  |
| `marketValue` | integer | no |  |  |

### `PlayerMaster`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | no |  |  |
| `name` | string | no |  |  |
| `nickname` | string | no |  |  |
| `slug` | string | no |  |  |
| `points` | integer | no |  |  |
| `weekPoints` | integer | no |  |  |
| `marketValue` | integer | no |  |  |
| `positionId` | integer | no |  |  |
| `playerStatus` | string | no |  |  |
| `teamId` | integer | no |  |  |
| `lastSeasonPoints` | integer | no |  |  |
| `averagePoints` | number \| integer | no |  |  |
| `images` | JsonObject-Output | no |  |  |
| `lastStats` | array[PlayerStatWeek] | no |  |  |
| `team` | ClubTeam | no |  | Real-world club metadata on a player. |

### `PlayerProfileResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `birth_date` | string | no |  |  |
| `availability` | object | no |  |  |
| `injury_history_coverage` | string | no |  |  |
| `fantasy_season_total` | number | no |  |  |
| `fantasy_season_matches` | integer | no |  |  |
| `injury` | Injury | yes |  |  |
| `form` | FormStat | no |  | Published numeric form value or categorical arrow rating. |
| `start_probability` | StartProbability | yes |  |  |
| `injury_risk` | InjuryRiskInfo | yes |  |  |
| `injury_history` | array[InjuryHistoryEntry] | no |  |  |
| `max_profitable_bid` | MaxProfitableBid | yes |  |  |
| `hierarchy` | Hierarchy | yes |  |  |
| `news` | array[fantasy_api__schemas__player_stats__NewsItem] | no |  |  |
| `averages` | array[AveragePerMatch] | no |  |  |
| `source_url` | string | no |  |  |

### `PlayerRadar`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | string | yes |  |  |
| `club` | string | yes |  |  |
| `age` | integer | yes |  |  |
| `season` | string | yes |  |  |
| `competition` | string | yes |  |  |
| `period` | string | yes |  |  |
| `minutes` | integer | yes |  |  |
| `profile` | string | yes |  |  |
| `profile_label` | string | yes |  |  |
| `position` | string | yes |  |  |
| `source` | string | yes |  |  |
| `method` | string | yes |  |  |
| `recipe_version` | string | yes |  |  |
| `snapshot_id` | string | yes |  |  |
| `fetched_at` | string | yes |  |  |
| `data_as_of` | string | yes |  |  |
| `cohort` | RadarCohort | yes |  | Published or documented population; unknown fields remain explicitly absent. |
| `axes` | array[RadarAxis] | yes |  |  |
| `comparison_key` | string | yes |  |  |
| `comparison_reason` | string | yes |  |  |
| `stale` | boolean | yes |  |  |
| `warnings` | array[string] | yes |  |  |

### `PlayerRef`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | yes |  |  |
| `name` | string | no |  |  |
| `nickname` | string | no |  |  |
| `slug` | string | no |  |  |
| `team_id` | integer | no |  |  |
| `team_name` | string | no |  |  |
| `position_id` | integer | no |  |  |

### `PlayerStatWeek`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `weekNumber` | integer | no |  |  |
| `totalPoints` | integer | no |  |  |
| `isInIdealFormation` | boolean | no |  |  |
| `stats` | JsonObject-Output | no |  |  |

### `PlayerStatsIndex`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player` | PlayerRef | yes |  |  |
| `season` | string | yes |  |  |
| `segments` | array[SegmentDescriptor] | no |  |  |
| `generated_at` | string | yes |  |  |

### `PlayerTeamOffers`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `offers` | array[MarketOffer] | no |  |  |
| `bids` | array[MarketBid] | no |  |  |

### `PredictedCoach`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `photoUrl` | string | no |  |  |
| `matchday` | integer | no |  |  |
| `rotations` | string | no |  |  |
| `matchdayPredictability` | string | no |  |  |
| `seasonPredictabilityPercent` | integer | no |  |  |
| `seasonPredictabilityLabel` | string | no |  |  |

### `PredictedPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `role` | string | yes |  |  |
| `profileUrl` | string | no |  |  |
| `photoUrl` | string | no |  |  |
| `probability` | integer | no |  |  |
| `formArrow` | integer | no |  |  |
| `position` | string | no |  |  |

### `PredictedSummary`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `averageFormArrow` | integer | no |  |  |
| `averageProbability` | integer | no |  |  |
| `substituteRisk` | string | no |  |  |

### `PredictionSection`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `matchday` | integer | no |  |  |
| `coach` | PredictedCoach | no |  | Coach report for the published matchday. |
| `starters` | array[PredictedPlayer] | yes |  |  |
| `alternatives` | array[PredictedPlayer] | yes |  |  |
| `summary` | PredictedSummary | no |  | Published XI averages. |

### `PremiumConfigurations`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `loan` | LoanPremiumConfig | no |  | Loan premium configuration. |
| `ideal` | IdealPremiumConfig | no |  | Ideal lineup premium configuration. |

### `PremiumEntitlementsResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `league_id` | string | yes |  |  |
| `premium` | boolean | yes |  |  |
| `modules` | PremiumModuleFlags | yes |  | Whether each premium module is available; ``False`` also covers unknown upstream. |
| `formations` | array[string] | yes |  |  |
| `loan` | PremiumLoanTerms | no |  | Loan settings as Fantasy reports them; ``None`` means upstream omitted the value. |
| `ideal` | PremiumIdealTerms | no |  | Ideal XI settings as Fantasy reports them. |

### `PremiumFeatures`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formations` | boolean | no |  |  |
| `captain` | boolean | no |  |  |
| `bench` | boolean | no |  |  |
| `loan` | boolean | no |  |  |
| `ideal` | boolean | no |  |  |
| `coach` | boolean | no |  |  |

### `PremiumIdealTerms`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `reward` | integer | no |  |  |

### `PremiumLoanTerms`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `duration` | integer | no |  |  |
| `max_loans` | integer | no |  |  |
| `min_percentage` | number | no |  |  |
| `enable_conclude` | boolean | no |  |  |

### `PremiumModuleFlags`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formations` | boolean | yes |  |  |
| `captain` | boolean | yes |  |  |
| `bench` | boolean | yes |  |  |
| `coach` | boolean | yes |  |  |
| `loan` | boolean | yes |  |  |
| `ideal` | boolean | yes |  |  |

### `PrizeInformation`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `title` | string | no |  |  |
| `description` | string | no |  |  |

### `RadarAxis`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `key` | string | yes |  |  |
| `label` | string | yes |  |  |
| `definition` | string | yes |  |  |
| `percentile` | number | yes |  |  |
| `source` | string | yes |  |  |
| `source_metric` | string | yes |  |  |
| `status` | string | yes |  |  |

### `RadarCandidate`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | string | yes |  |  |
| `club` | string | no |  |  |
| `profile` | string | yes |  |  |

### `RadarCohort`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | yes | minLength=1 |  |
| `label` | string | yes | minLength=1 |  |
| `reference_snapshot` | string | yes | minLength=1 |  |
| `eligibility` | string | yes | minLength=1 |  |
| `size` | integer | no |  |  |
| `minimum_minutes` | integer | no |  |  |

### `RadarCoverage`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `season` | string | yes |  |  |
| `identity_status` | string | yes |  |  |
| `data_status` | string | yes |  |  |
| `reason_code` | string | yes |  |  |
| `default_profile` | string | no |  |  |
| `available_profiles` | array[string] | no |  |  |
| `profile_errors` | object | no |  |  |
| `last_success_at` | string | no |  |  |
| `last_attempt_at` | string | no |  |  |
| `last_error_code` | string | no |  |  |
| `stale` | boolean | no |  |  |
| `dataset_id` | string | yes |  |  |
| `catalog_snapshot_id` | string | yes |  |  |

### `RadarResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `season` | string | yes |  |  |
| `available_seasons` | array[string] | yes |  |  |
| `status` | string | yes |  |  |
| `reason` | string | yes |  |  |
| `radars` | array[PlayerRadar] | yes |  |  |
| `coverage` | RadarCoverage | no |  | One accounted master ID in a published season, with safe product reason codes. |
| `default_profile` | string | no |  |  |
| `compatible_players` | array[RadarCandidate] | no |  |  |
| `comparison` | PlayerRadar | no |  | Ready-to-render radar; compatibility is assigned by the application service. |
| `comparison_reason` | string | no |  |  |

### `RecentMatch`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `fixture` | FixtureRef | yes |  |  |
| `minutes` | MinutesPlayed | yes |  |  |
| `fantasy_points_total` | integer | no |  |  |
| `stats` | FixtureStats | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |

### `RecentMatchesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `matches` | array[RecentMatch] | no |  |  |

### `RosterCoverage`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `players` | integer | yes |  |  |
| `matchweeks` | array[integer] | yes |  |  |
| `shortWindow` | boolean | yes |  |  |

### `RosterMvp`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string | yes |  |  |
| `name` | string | yes |  |  |
| `points` | integer | yes |  |  |
| `positionId` | integer | no |  |  |

### `RosterPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string | yes |  |  |
| `name` | string | yes |  |  |
| `positionId` | integer | no |  |  |
| `points` | integer | no |  |  |
| `stats` | RosterStatLine | yes |  | Event counts for one footballer. Missing counts stay null. |

### `RosterSection`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `mvps` | array[RosterMvp] | yes |  |  |
| `players` | array[RosterPlayer] | yes |  |  |
| `totals` | RosterStatLine | yes |  | Event counts for one footballer. Missing counts stay null. |
| `coverage` | RosterCoverage | yes |  | How many footballers and matchweeks the totals include. |

### `RosterStatLine`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `minutes` | integer | no |  |  |
| `goals` | integer | no |  |  |
| `assists` | integer | no |  |  |
| `dribbles` | integer | no |  |  |
| `penaltiesCommitted` | integer | no |  |  |
| `penaltiesSaved` | integer | no |  |  |
| `shots` | integer | no |  |  |
| `recoveries` | integer | no |  |  |
| `saves` | integer | no |  |  |
| `ballsLost` | integer | no |  |  |
| `yellowCards` | integer | no |  |  |
| `redCards` | integer | no |  |  |

### `RosterStats`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `clubId` | integer | yes |  |  |
| `season` | string | yes |  |  |
| `scope` | string | no |  |  |
| `source` | string | no |  |  |
| `players` | array[RosterStatsPlayer] | yes |  |  |
| `totals` | RosterStatLine | yes |  | Event counts for one footballer. Missing counts stay null. |
| `coverage` | RosterStatsCoverage | yes |  | How many squad pages were read for the season totals. |

### `RosterStatsCoverage`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `requested` | integer | yes |  |  |
| `read` | integer | yes |  |  |
| `unavailable` | integer | yes |  |  |

### `RosterStatsPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string | yes |  |  |
| `available` | boolean | yes |  |  |
| `stats` | RosterStatLine | yes |  | Event counts for one footballer. Missing counts stay null. |

### `ScoredPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `name` | string | yes |  |  |
| `position` | integer | yes | min=1, max=4 |  |
| `club_id` | integer | yes |  |  |
| `source` | string | yes |  |  |
| `player_team_id` | string | no |  |  |
| `market_value` | integer | yes | min=0 |  |
| `lineup_score` | string | yes |  |  |
| `trading_score` | string | yes |  |  |
| `combined_score` | string | yes |  |  |
| `sections` | array[SectionScore] | no |  |  |
| `omissions` | array[string] | no |  |  |
| `news` | array[fantasy_api__schemas__player_stats__NewsItem] | no |  |  |
| `protection_advice` | boolean | no |  |  |
| `acquisition_method` | string | no |  |  |
| `settlement_at` | string | no |  |  |
| `clause_price` | integer | no |  |  |
| `sale_settlement_at` | string | no |  |  |
| `sale_offer_id` | string | no |  |  |
| `sale_offer_market_id` | string | no |  |  |
| `sale_offer_amount` | integer | no |  |  |
| `sale_offer_expires_at` | string | no |  |  |
| `listed_for_sale` | boolean | no |  |  |
| `competing_bids` | integer | no |  |  |
| `bid_suggestion` | BidSuggestion | no |  | Suggested market bid and the evidence behind it; never placed by the builder. |

### `ScoutingNotification`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string | yes |  |  |
| `leagueId` | string | yes |  |  |
| `leagueName` | string | yes |  |  |
| `playerId` | string | yes |  |  |
| `playerName` | string | yes |  |  |
| `kind` | string | yes |  |  |
| `createdAt` | string | yes |  |  |
| `readAt` | string | no |  |  |

### `ScoutingResult`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `ok` | boolean | no |  |  |

### `SectionScore`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `section` | string | yes |  |  |
| `criteria` | array[Criterion] | yes |  |  |
| `lineup_raw` | string | yes |  |  |
| `trading_raw` | string | yes |  |  |
| `lineup_lower` | string | yes |  |  |
| `lineup_upper` | string | yes |  |  |
| `trading_lower` | string | yes |  |  |
| `trading_upper` | string | yes |  |  |
| `lineup_normalized` | string | yes |  |  |
| `trading_normalized` | string | yes |  |  |
| `effective_weight` | string | yes |  |  |

### `SegmentDescriptor`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `href` | string | yes |  |  |
| `auth` | string | yes |  |  |
| `sources` | array[string] | yes |  |  |
| `requires_scraper` | boolean | yes |  |  |
| `available` | boolean | yes |  |  |
| `query` | array[string] | yes |  |  |

### `SegmentError`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `segment` | string | yes |  |  |
| `code` | string | yes |  |  |
| `detail` | string | yes |  |  |

### `SegmentWarning`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `code` | string | yes |  |  |
| `source` | string | no |  |  |
| `detail` | string | no |  |  |

### `ShieldStatus`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `isShielded` | boolean | no |  |  |

### `ShieldWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerId` | string \| integer | yes |  |  |
| `rewardedAdType` | string | yes |  |  |
| `rewardedAd` | integer | yes |  |  |

### `SourceStatus`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `name` | string | yes |  |  |
| `status` | string | no |  |  |
| `cached` | boolean | no |  |  |
| `fetched_at` | string | no |  |  |

### `SquadPlayer`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `playerTeamId` | string | no |  |  |
| `buyoutClause` | integer | no |  |  |
| `buyoutClauseLockedEndTime` | string | no |  |  |
| `isShielded` | boolean | no |  |  |
| `managerId` | integer | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `playerMarket` | PlayerMarket | no |  | Market listing for a player on a team. |
| `playerMaster` | PlayerMaster | no |  | Master player card. |

### `StandingClub`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | yes | >0 |  |
| `name` | string | yes | minLength=1 |  |
| `badgeUrl` | string | yes |  |  |

### `StandingCompetition`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | integer | yes | >0 |  |
| `name` | string | yes | minLength=1 |  |

### `StandingMatch`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `matchId` | string | yes | minLength=1 |  |
| `kickoffAt` | string | yes |  |  |
| `opponent` | StandingClub | yes |  | Real Fantasy club identity, never a manager's team id. |
| `venue` | string | yes |  |  |
| `goalsFor` | integer | yes | min=0 |  |
| `goalsAgainst` | integer | yes | min=0 |  |
| `result` | string | yes |  |  |

### `StandingRow`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `position` | integer | no |  |  |
| `previousPosition` | integer | no |  |  |
| `points` | integer | no |  |  |
| `livePoints` | integer | no |  |  |
| `team` | StandingTeam | no |  | Team row nested under standing. |
| `teamId` | string \| integer | no |  |  |
| `name` | string | no |  |  |

### `StandingTeam`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `managerId` | integer | no |  |  |
| `banned` | boolean | no |  |  |
| `managerWarned` | boolean | no |  |  |
| `isAdmin` | boolean | no |  |  |
| `teamValue` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `teamMoney` | integer | no |  |  |
| `avatar` | string | no |  |  |
| `manager` | Manager | no |  | Manager identity. |

### `StartProbability`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `matchweek` | integer | no |  |  |
| `percent` | integer | no |  |  |
| `raw` | string | no |  |  |

### `StatSource`

Type: `string`

### `StatValue`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `count` | integer | no |  |  |
| `fantasy_points` | integer | no |  |  |
| `dazn_points` | integer | no |  |  |
| `source` | StatSource | no |  |  |

### `TargetWeek`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `week` | integer | yes |  |  |
| `first_kickoff` | string | yes |  |  |
| `sales_deadline` | string | yes |  |  |
| `clauses_deadline` | string | yes |  |  |
| `protection_deadline` | string | yes |  |  |

### `TeamDetail`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `id` | string \| integer | no |  |  |
| `managerId` | integer | no |  |  |
| `banned` | boolean | no |  |  |
| `position` | integer | no |  |  |
| `startingWeek` | string | no |  |  |
| `teamMoney` | integer | no |  |  |
| `playersNumber` | integer | no |  |  |
| `teamValue` | integer | no |  |  |
| `teamPoints` | integer | no |  |  |
| `manager` | Manager | no |  | Manager identity. |
| `players` | array[SquadPlayer] | no |  |  |
| `loanedPlayers` | array[JsonValue-Output] | no |  |  |

### `TeamLineup`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `formation` | LineupFormation | no |  | Formation block nested under a Fantasy lineup response. |
| `teamId` | string \| integer | no |  |  |
| `weekNumber` | integer | no |  |  |

### `TeamMoney`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `teamMoney` | integer | no |  |  |
| `teamInvestment` | integer | no |  |  |

### `TradeAlternative`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `method` | string | yes |  |  |
| `suggested_amount` | integer | yes | min=0 |  |
| `conditions` | array[string] | yes |  |  |

### `TradePlan`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `acquisitions` | array[ScoredPlayer] | yes |  |  |
| `trading_purchases` | array[ScoredPlayer] | yes |  |  |
| `sales` | array[ScoredPlayer] | yes |  |  |
| `steps` | array[TradeStep] | yes |  |  |
| `retained_player_ids` | array[string] | yes |  |  |
| `resulting_player_ids` | array[string] | yes |  |  |
| `projected_cash` | integer | yes |  |  |
| `squad_value` | integer | yes |  |  |
| `squad_count` | integer | yes |  |  |
| `reserved_squad_slots` | integer | no | min=0 |  |
| `funding_status` | string | no |  |  |
| `final_floor` | integer | no |  |  |
| `shortfall` | integer | no | min=0 |  |
| `listing_suggestions` | array[ListingSuggestion] | no |  |  |

### `TradeStep`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `action` | string | yes |  |  |
| `player_id` | string | yes |  |  |
| `player_team_id` | string | no |  |  |
| `method` | string | yes |  |  |
| `estimate` | integer | yes |  |  |
| `settlement_at` | string | yes |  |  |
| `cash_after` | integer | yes |  |  |
| `squad_value_after` | integer | yes |  |  |
| `squad_count_after` | integer | yes |  |  |
| `debt_limit` | integer | yes |  |  |
| `conditions` | array[string] | yes |  |  |
| `market_value` | integer | no |  |  |
| `offer_id` | string | no |  |  |
| `offer_market_id` | string | no |  |  |
| `offer_expires_at` | string | no |  |  |
| `bid_suggestion` | BidSuggestion | no |  | Suggested market bid and the evidence behind it; never placed by the builder. |
| `alternatives` | array[TradeAlternative] | no |  |  |

### `Travel`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `distance_km` | number | no |  |  |
| `mode` | string | no |  |  |
| `from_venue` | Venue | no |  |  |
| `to_venue` | Venue | no |  |  |
| `player_team_travels` | boolean | no |  |  |
| `reason` | string | no |  |  |

### `UpcomingMatch`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `fixture` | FixtureRef | yes |  |  |
| `kickoff` | string | no |  |  |
| `weather` | MatchWeather | yes |  |  |
| `travel` | Travel | yes |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |

### `UpcomingMatchesResponse`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `player_id` | string | yes |  |  |
| `player` | PlayerRef | no |  |  |
| `season` | string | yes |  |  |
| `generated_at` | string | yes |  |  |
| `sources` | array[SourceStatus] | no |  |  |
| `warnings` | array[SegmentWarning] | no |  |  |
| `matches` | array[UpcomingMatch] | no |  |  |

### `Venue`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `club_key` | string | yes |  |  |
| `stadium` | string | no |  |  |
| `city` | string | no |  |  |
| `lat` | number | yes |  |  |
| `lon` | number | yes |  |  |
| `country` | string | no |  |  |

### `WatchWrite`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `marketAlert` | boolean | yes |  |  |
| `clauseAlert` | boolean | yes |  |  |
| `leadHours` | integer | no |  |  |

### `WeatherReason`

Type: `string`

### `WeatherSnapshot`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `temperature_c` | number | yes |  |  |
| `feels_like_c` | number | no |  |  |
| `humidity_pct` | integer | no |  |  |
| `wind_speed_ms` | number | no |  |  |
| `precipitation_probability` | number | no |  |  |
| `rain_mm` | number | no |  |  |
| `condition` | string | yes |  |  |
| `condition_code` | integer | no |  |  |
| `icon` | string | no |  |  |
| `forecast_for` | string | yes |  |  |
| `granularity` | string | no |  |  |
| `source` | string | no |  |  |

### `WeekWeather`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `weekNumber` | integer | yes |  |  |
| `generatedAt` | string | yes |  |  |
| `matches` | array[FixtureWeather] | yes |  |  |

### `fantasy_api__schemas__clubs__NewsItem`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `title` | string | yes |  |  |
| `url` | string | yes |  |  |
| `publishedAt` | string | no |  |  |
| `kind` | string | no |  |  |
| `target` | string | no |  |  |

### `fantasy_api__schemas__player_stats__NewsItem`

| Field | Type | Required | Constraints | Description |
|-------|------|----------|-------------|-------------|
| `title` | string | yes |  |  |
| `url` | string | no |  |  |
| `published_at` | string | no |  |  |
| `source` | string | no |  |  |
