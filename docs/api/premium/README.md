# Premium API

Which LaLiga Fantasy Premium modules the caller may use in each league. Part of the
[premium epic](https://github.com/andreshere00/LaLiga-Fantasy-Builder/issues/85).
To add a route, follow [Adding endpoints](../adding-endpoints.md).

Fantasy grants and enforces Premium. This API only decides, failing closed, whether it may
offer or forward a premium module. It never grants a module and never computes official points.

## Routes

| Method | Path | Upstream | Response model |
|--------|------|----------|----------------|
| `GET` | `/leagues/{league_id}/premium` | `{CMP}/leagues` | `PremiumEntitlementsResponse` |

Requires `Authorization: Bearer <internal JWT>`. The league must be in the caller's own
`GET /leagues` list, otherwise **404**. Entitlements are read fresh on every call, because the
league admin can switch a module off at any time; nothing is cached across callers.
Only the matched league's row is validated, so a malformed row for another league does not
block this one; a malformed matched row is **502**.

## Entitlement rules

A module is available only when `league.premium` is `true` **and**
`config.premiumFeatures.<module>` is `true`. A missing, `null` or non-boolean value (`1`,
`"yes"`) means "not available"; `GET /leagues` reports a non-boolean flag as `null`.
Unknown upstream flags are ignored.

| Module | Upstream flag | Effect in this API |
|--------|---------------|--------------------|
| `formations` | `premiumFeatures.formations` | Adds `5,2,3`, `4,6,0`, `4,2,4`, `3,6,1`, `3,3,4` to `formations` and to the lineup builder |
| `captain` | `premiumFeatures.captain` | Allows `captain` on the lineup PUT |
| `bench` | `premiumFeatures.bench` | Allows `bench` on the lineup PUT |
| `coach` | `premiumFeatures.coach` | Allows `coach` on the lineup PUT |
| `loan` | `premiumFeatures.loan` | Returns `loan` terms from `premiumConfigurations.loan` |
| `ideal` | `premiumFeatures.ideal` | Returns `ideal.reward` from `premiumConfigurations.ideal` |

`loan` and `ideal` are objects exactly when their module is available, otherwise `null`. Their
parameters are copied as Fantasy reports them and are `null` when upstream omits them. Their units (loan duration, fee percentage, reward as money or points) are still
unverified ([#86](https://github.com/andreshere00/LaLiga-Fantasy-Builder/issues/86)).

## Lineup write guard

`PUT /teams/{team_id}/lineup` checks entitlements when the body carries a non-empty `captain`,
`bench` or `coach` (`null`, `""` and `{}` do not count), or a premium `tactical_formation`. It resolves the league whose
`team.id` is `team_id` in the caller's leagues and returns **422**
`premium_feature_unavailable` when that league is not found or a required module is off.
No upstream write happens on rejection. Lineups without premium fields skip the check and
the extra leagues read.

```bash
curl -sS -H "Authorization: Bearer ${INTERNAL_JWT}" \
  http://localhost:8001/leagues/123/premium
cd backend/api && uv run fantasy-leagues --jwt "$INTERNAL_JWT"   # prints a Premium: line
```
