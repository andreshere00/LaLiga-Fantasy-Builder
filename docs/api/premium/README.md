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

## Entitlement rules

A module is available only when `league.premium` is `true` **and**
`config.premiumFeatures.<module>` is `true`. A missing or `null` value means "not available".
Unknown upstream flags are ignored.

| Module | Upstream flag | Effect in this API |
|--------|---------------|--------------------|
| `formations` | `premiumFeatures.formations` | Adds `5,2,3`, `4,6,0`, `4,2,4`, `3,6,1`, `3,3,4` to `formations` and to the lineup builder |
| `captain` | `premiumFeatures.captain` | Reported in `modules` |
| `bench` | `premiumFeatures.bench` | Reported in `modules` |
| `coach` | `premiumFeatures.coach` | Reported in `modules` |
| `loan` | `premiumFeatures.loan` | Returns `loan` terms from `premiumConfigurations.loan` |
| `ideal` | `premiumFeatures.ideal` | Returns `ideal.reward` from `premiumConfigurations.ideal` |

`loan` and `ideal` parameters are copied as Fantasy reports them and are `null` when upstream
omits them. Their units (loan duration, fee percentage, reward as money or points) are still
unverified ([#86](https://github.com/andreshere00/LaLiga-Fantasy-Builder/issues/86)).

```bash
curl -sS -H "Authorization: Bearer ${INTERNAL_JWT}" \
  http://localhost:8001/leagues/123/premium
```
