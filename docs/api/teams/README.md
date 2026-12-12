# Teams API

Authenticated LaLiga team money and lineup routes under `{CMP}/teams/...`.
Real-club dossiers live under [Clubs](../clubs/README.md).
To add a route, follow [Adding endpoints](../adding-endpoints.md).

## Routes

| Method | Path | Upstream | Response model |
|--------|------|----------|----------------|
| `GET` | `/teams/{team_id}/money` | `{CMP}/teams/{id}/money` | `TeamMoney` |
| `GET` | `/teams/{team_id}/lineup` | `{CMP}/teams/{id}/lineup` | `TeamLineup` |
| `GET` | `/teams/{team_id}/lineup/week/{week}` | `.../lineup/week/{week}` | `TeamLineup` |
| `PUT` | `/teams/{team_id}/lineup` | `{CMP}/teams/{id}/lineup` | `TeamLineup` |

All require `Authorization: Bearer <internal JWT>`. Models:
`fantasy_api.schemas.teams` (`extra="allow"` on reads).
Pydantic validates API inputs and outputs; lineup writes reject extra fields. The
frontend validates its camelCase DTOs with Zod and maps them to the existing wire keys.

## Identifiers

| Id | Source |
|----|--------|
| `teamId` | `league.team.id` from `GET /leagues`, standing, or teams list |
| `playerTeamId` | Roster slot id (not master `playerId`) |
| `week` | Matchweek (`>= 1`) |

## Notes

- **Money:** `teamMoney` / `teamInvestment` for the caller's team. Rivals are
  often empty or sparse.
  Gross/net bid reservation semantics are still unverified: stored market and
  league field captures have no paired money amounts/timestamps. The frontend
  labels `reported cash - distinct active bids` as **Estimated available**, a
  conservative estimate. `teamInvestment` is not assumed to mean pending bids.
  See [market projection evidence](../../frontend.md#data-loading-usemarketboard).
- **Lineup PUT:** slots are `playerTeamId`. Base slots (`goalkeeper`,
  `defender`, `midfield`, `striker`, `tactical_formation`) are required
  (Fantasy full replace). Unknown JSON keys → 422. Optional unofficial
  premium fields: `coach`, `captain`, `bench`. When any of them is non-empty, or the
  formation is a premium one, the API first checks the team's league entitlements and
  returns 422 `premium_feature_unavailable` without writing if the module is off
  ([Premium](../premium/README.md#lineup-write-guard)).
- **Ownership:** this API does not check that `team_id` belongs to the JWT
  user; Fantasy does. Take `team_id` from `GET /leagues`.

```bash
cd backend/api
uv run fantasy-teams --jwt "$INTERNAL_JWT"
uv run fantasy-teams --team-id "$TEAM_ID" --week 5 --json
```

Frontend lineup saves reconcile affected reads after an invalid successful response
without retrying the PUT. Listing replacements validate the full replacement and
both identifiers before cancelling the previous listing.
