# Buyout API

Authenticated LaLiga buyout clauses and player shielding under
`{CMP}/league/{leagueId}/...`. All public routes use the `/buyout` prefix.
To add a route, follow [Adding endpoints](../adding-endpoints.md).

Upstream confidence for these routes is **Medium** (community catalog; not
live-verified here).

## Routes

| Method | Path | Upstream | Response model |
|--------|------|----------|----------------|
| `GET` | `/buyout/leagues/{league_id}/player-teams/{player_team_id}/shield` | `.../player-team/{id}/check-shield` | `ShieldStatus` |
| `POST` | `/buyout/leagues/{league_id}/player-teams/{player_team_id}/pay` | `.../buyout/{id}/pay` | `BuyoutMutationResult` |
| `POST` | `/buyout/leagues/{league_id}/player-teams/{player_team_id}/increase` | `.../buyout/{id}/increase` | `BuyoutMutationResult` |
| `PUT` | `/buyout/leagues/{league_id}/shield` | `.../shield/player` | `BuyoutMutationResult` |

All require `Authorization: Bearer <internal JWT>`. Read models use
`extra="allow"`. Write bodies use `extra="forbid"`.
Pydantic validates shield responses and mutation requests; frontend buyout contracts
use camelCase Zod schemas and map to the existing API wire format.

The legacy `PUT .../buyout/player` increase contract is **not** proxied
(low confidence; superseded by `POST .../increase`).

## Identifiers

| Id | Source |
|----|--------|
| `leagueId` | `GET /leagues` (`id`) |
| `playerTeamId` | Team roster (`playerTeamId` on squad slots), market payloads |

Shield activation names the field `playerId`, but Fantasy expects the
**squad-entry id** (`playerTeamId`), not the master footballer id. Observed
clients send `rewardedAdType` `"Blindaje"` and `rewardedAd` `1`; the API
forwards whatever the client supplies.

## Notes

- **Ownership:** this API does not verify that ids belong to the JWT user;
  Fantasy enforces access. Obtain ids from `GET /leagues`, team squads, or
  player league cards (`buyoutClause`, `isShielded` on reads).
- **CLI:** `fantasy-buyout` prints a one-line shield summary. `--json` prints
  the league id, squad-entry id, and shield body. `fantasy-browser-session
  buyout-analysis` is **read-only** (shield status only; no pay, increase, or
  activate in automated flows).
- **Auto-market:** an [armed buy rule](../auto-market/README.md) may pay a release clause
  through `AutoMarketWriter` after the user confirmed it, only once the clause is unlocked
  and the shield is confirmed inactive. An armed raise rule may increase the clause of your
  own player once, just before its protection ends. Nothing automatic activates shields.
- **Frontend:** the [market screen](../../frontend.md#market-screen) calls
  `POST .../pay` after confirmation when a clause is unlocked. Lock countdowns
  use `buyoutClauseLockedEndTime` on market `playerTeam` or, when missing, on
  the seller’s `GET /leagues/{id}/teams/{team_id}` roster entry. No automated
  pay from CLIs or browser-session flows; only an armed auto-market rule pays unattended.

```bash
cd backend/api
uv run fantasy-buyout --league-id 123 --player-team-id pt-9 --json
```

```bash
cd backend/auth
uv run fantasy-browser-session buyout-analysis \
  --league-id 123 --player-team-id pt-9 --json
```

Money request fields require positive integer JSON numbers; booleans, fractional
amounts and numeric strings are rejected before an upstream write. Frontend
mutations refresh affected reads when a successful HTTP response cannot be
validated, and do not automatically retry the write.
