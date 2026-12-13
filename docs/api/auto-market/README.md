# Automatic market rules

A user arms a rule once; a private worker then sells, buys or raises a release clause for them
when a market-value threshold is met or a clause protection is about to end. **Arming a rule in its confirmation dialog is the explicit confirmation**
for the writes that rule names. Rules fire once and then disarm, except list-only sell rules,
which keep the player on the market until they end.

This page documents the stored rules, the HTTP contract and how a pass evaluates and
executes them. The worker process that schedules passes is documented with the deployment.

## Rules

| Field | Meaning |
| --- | --- |
| `side` | `sell` your squad entry, `buy` a player, or `raise` the release clause of your squad entry |
| `target` | `market` (sell, or bid on a listing) or `clause` (pay a rival's release clause, or raise your own) |
| `playerId` / `playerTeamId` | Master player id / squad-entry id. `playerTeamId` is required to sell, to raise and to pay a clause |
| `triggerKind` | `relative` (`triggerPercent`), `absolute` (`triggerAmount`, whole euros) or `none` (sell only: keep the player listed and never accept an offer; needs `priceMode: market_value` and no trigger fields) or `unlock` (follows the end of the clause protection, see [below](#rules-tied-to-the-clause-protection)) |
| `hoursBefore` | Sell with `unlock` only, and required there: hours before the unlock, 1–168 |
| `listNow` | Sell only. List on the next pass without waiting for the threshold, then sell to an offer that reaches it. Implied by `triggerKind: none` |
| `priceMode` | `threshold` or `market_value`: the amount used to list, accept offers or bid. Not allowed for a clause, which always costs its clause price |
| `bidAmount` | Optional bid override for a market buy; never above `maxSpend` |
| `maxSpend` | Required for buys, except with `unlock`, which does not take it; the most the rule may ever spend |
| `expiresAt` | Optional deadline with a timezone; must be in the future |

A relative trigger is a percentage of the market value **when the rule was armed**
(`baselineValue`). Sells wait for a rise (0.1–500%), buys for a drop (0.1–99%), with at most
two decimals. The derived `thresholdAmount` is the value the rule waits for: relative sells
round up and relative buys round down, so a rule never fires short of the confirmed
percentage. Absolute triggers use the amount as given (1–999,999,999).

### Rules tied to the clause protection

`triggerKind: unlock` ignores the market-value threshold and follows
`buyoutClauseLockedEndTime`, read again on every pass:

| Rule | `triggerPercent` | Acts |
| --- | --- | --- |
| `buy`, `target: clause` | Optional, 0–500: the most the clause may exceed the market value **at the moment of paying**. `0` pays at most the market value; omitted means no price limit | As soon as the protection ends. Always bounded by your cash |
| `sell` | Not allowed; needs `priceMode: market_value` | `hoursBefore` the unlock: lists the player at the market value and accepts an offer from that value |
| `raise`, `target: clause` | Required, 0.1–500: the increase over the current clause, rounded up | 15 minutes before the unlock |

If the protection had already ended when the rule was armed, it acts on its next check. A `sell` or
`raise` armed before that and still waiting when the protection ends (no cash, an expired
permission) becomes `expired` with `protection_ended` instead of acting late. A buy keeps waiting.
While one of these rules is armed, a failed pass is retried after at most five minutes, so the
longer backoff cannot skip the unlock. A sell rule lists the player;
it does not guarantee a buyer before the unlock. A `raise` is independent of `sell`, so one
player may have both. Migration `0007_auto_market_clause_protection.sql` adds them.

A raise costs money. What Fantasy charges for it is not verified here (the upstream route is
medium confidence, see [Buyout](../buyout/README.md)), so the worker requires cash for the
**whole increase** and otherwise skips it with `insufficient_funds`.

## API

All routes require an application Bearer JWT and use app-owned PostgreSQL. The owner is the
verified JWT `sub`; a caller `user_id` is never accepted. Write bodies use `extra="forbid"`.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/auto-market/leagues/{league_id}/rules` | Rules newest first with derived threshold, latest attempt, worker status, `grantExpiresAt` and `lastError` |
| POST | `/auto-market/leagues/{league_id}/rules` | Arm a rule (201). Verifies league membership and the player, snapshots the baseline and creates the write delegation |
| PUT | `/auto-market/leagues/{league_id}/rules/{rule_id}` | Replace an `armed` rule and re-baseline it. Listed, running or finished rules return 404 |
| DELETE | `/auto-market/leagues/{league_id}/rules/{rule_id}` | Cancel an `armed` or `listed` rule; revokes the delegation when it was the last live rule |
| POST | `/auto-market/leagues/{league_id}/grant` | Renew the league's write delegation for 30 days and resume it (no body). See [Renewing the permission](#renewing-the-permission) |
| GET | `/auto-market/leagues/{league_id}/executions?limit=50` | Newest attempted market writes |
| DELETE | `/auto-market/account` | Erase rules and history, revoke every write delegation |

Errors: 401 missing JWT or `needs_reauth`; 404 unknown league, player outside your squad
(sell), player already yours (buy), mismatched squad entry, or no live rule; 409 `rule_exists`
(one live rule per player and side); 422 invalid or incoherent body, or a past `expiresAt`;
502 unexpected upstream shape. Upstream bodies and LaLiga tokens are never returned.

Rule states: `armed`, `listed`, `executing`, `executed`, `failed`, `cancelled`, `expired`.

## Storage and delegation

Migration `0002_auto_market.sql` adds `auto_market_leagues`, `auto_market_rules` and
`auto_market_executions` to the application database. `AUTO_MARKET_DATABASE_URL` selects it
and defaults to `SCOUTING_DATABASE_URL`. A partial unique index allows one live rule per
owner, league, player and side.

Background writes use an **explicit opaque write grant**, never a persisted browser JWT:

1. `POST .../rules` creates it through Auth `PUT /internal/auto-market/leagues/{league_id}/grant`
   with the caller's JWT and `INTERNAL_SERVICE_TOKEN`. It expires after 30 days and is renewed
   when a rule is armed or saved, or when you [renew it](#renewing-the-permission). Auth returns
   the expiry, which the API stores per league (migration `0005_auto_market_grant_expiry.sql`).
2. The worker redeems it with `POST /internal/auto-market/leagues/{league_id}/bearer` and the
   separate `AUTO_MARKET_SERVICE_TOKEN`. A scouting read grant cannot redeem a write bearer.
3. Cancelling the last live rule, deleting the account, unlinking or re-pairing LaLiga revokes
   it. See [Auth](../../../backend/auth/README.md#auto-market-write-delegation).

### Renewing the permission

**Renew permission** in the *Auto market* sheet, after its confirmation, calls
`POST /auto-market/leagues/{league_id}/grant`. That confirmation is the explicit user action
that lets **every live rule of the league**, auto-buys included, act for 30 more days; the
dialog shows how many rules of each side it covers. Rules are not edited or re-baselined, so
`listed` list-only rules keep running without being cancelled.

The route needs your JWT. It returns 404, without creating a delegation, when the league has no
live rule or you are no longer in it, and 401 `needs_reauth` when your LaLiga session ended
(link the account again, then renew). A league paused as `needs_reauth` or `not_member` is
checked again at once. The worker cannot renew: it holds only `AUTO_MARKET_SERVICE_TOKEN`,
which redeems a grant and never extends it. Nothing renews automatically.

`grantExpiresAt` is `null` for a league with no live rule, and for rules stored before this
field existed until the next arm, save or renewal. It is the expiry Auth reported then: after
unlinking or re-pairing LaLiga the delegation is revoked at once, whatever the date says.

Upgrade the API before Auth. The new API accepts an older Auth's grant response without
`expires_at` (it stores `grantExpiresAt` as `null`), but an older API rejects the new Auth
response, so arming, saving and renewing would answer 502 until the API is upgraded too.

Arm-time ownership checks are best effort when upstream omits the manager; the worker
rechecks ownership and availability immediately before every write.

## Evaluation and execution

`AutoMarketExecutor.evaluate(owner, league)` runs one bounded pass for a due league. It
redeems the write grant, resolves membership, then walks the live rules, reading the market,
the player card, the own roster, offers and the shield at most once each per pass. A 401
triggers one forced bearer refresh; a second 401 pauses the league as `needs_reauth`. A
failed read of one rule never blocks the others and marks the league `degraded`.

A write that hits 429 hands its claim back and backs the league off. Any other write failure,
or an unexpected error after the claim, fails the rule once and is never retried. A rejected
worker service token is a `502` deployment fault and degrades the league; it never reads as
`needs_reauth`. A timeout or dropped connection degrades the league with the same backoff.

Every pass that does not succeed stores why in `lastError` (and `lastErrorAt`), as
`<step>:<category>:<status>`: the step is `grant` (redeeming the write grant), `league`
(reading membership) or `rules` (reading or writing for a rule), for example
`rules:fantasy_error:429`, `grant:upstream_error:502`, `league:not_found` or
`league:network:ReadTimeout`. A clean pass clears it. The worker logs the same reason as
`auto_market_pass_failed` (or `auto_market_rule_read_failed` for one rule), with the league id
and our own error message only: never a token, a grant id or an upstream body. Migration
`0006_auto_market_last_error.sql` adds the two columns. Re-saving an armed rule (`PUT`) renews the grant and resumes a league paused
as `needs_reauth` or `not_member`. Cancelling a rule never depends on revoking the grant.

The market value is read from the player's league card. Values change roughly daily, so a
league is read every five minutes, every minute while a sell is `listed` and waiting for an
offer, and earlier when a clause unlocks sooner than that. List-only rules keep the
five-minute cadence.

| Rule | Fires when | Does |
| --- | --- | --- |
| Sell, `armed` | Value ≥ threshold (or at once with `listNow`) and the squad entry is still yours | Lists at `max(value, threshold)` (`threshold`) or at the value (`market_value`) |
| Sell, list only, `armed` | The squad entry is still yours | Lists at the value, or adopts an existing listing, and moves to `listed` |
| Sell, list only, `listed` | The player is off the market ten minutes or more after `listedAt` | Lists again at the current value; offers are never read or accepted |
| Sell, `listed` | A `pending` offer ≥ the stored accept floor exists | Accepts the highest such offer at its own amount |
| Buy, market | Value ≤ threshold, a non-direct-offer listing is open and you have no bid on it | Bids the value (`market_value`), or `max(value, bidAmount or threshold)` (`threshold`) |
| Sell, `unlock`, `armed` | The unlock is at most `hoursBefore` away and the squad entry is still yours | Lists at the value, then follows the `listed` row |
| Raise | The unlock is at most 15 minutes away, the squad entry is still yours, clauses enabled, cash covers the increase | Sets the clause to the current one plus `triggerPercent` |
| Buy, clause | Value ≤ threshold (or at once with `unlock`), clause unlocked, shield confirmed inactive, clauses enabled | Pays the current clause price |

The accept floor is stored when the player is listed: the confirmed threshold in `threshold`
mode, the value at that moment in `market_value` mode. A listing whose player left the squad
closes the rule as `executed`; one that is no longer on the market (gone, or past its
`expirationDate`) ten minutes or more after listing is listed
again at the current value, and the rule stays `listed`. A `listNow` rule for a player that is already on the market adopts that listing
and keeps selling to offers at the floor. Offers whose `status` is not exactly `pending` are never accepted.

A list-only rule ends only when you cancel it (the current listing stays on the market), the
player leaves your squad (`executed`), its `expiresAt` passes (`expired`, even while `listed`),
or a listing write fails (`failed`). It cannot be edited once `listed`. The write delegation
still expires 30 days after the last arm, save or [renewal](#renewing-the-permission) in that
league; the league then pauses as `needs_reauth` and nothing is relisted until you renew it.

A buy is skipped, and the rule stays `armed`, when the amount exceeds `maxSpend` or, with `unlock`,
the percentage over the market value (`over_market_limit`), the bidding
limit (cash plus 20% of squad value), cash for a clause, or the 24-player squad cap (players
plus active bids for a bid). Each skip reason is recorded once in the attempt history. A rule
fails permanently, with a reason, when the player left your squad (sell, raise) or already joined it
or changed owner (buy). A league card without `playerTeamId` does not prove a change of owner: the
clause buy is skipped with `snapshot_unavailable` and keeps waiting.

### At-most-once writes

Every write is preceded by a version-guarded claim (`armed`/`listed` to `executing`, committed
before the request). Concurrent passes lose the claim and never write. Writes are never
retried. A definite `401` releases the claim; any other failure, or a crash after the claim,
leaves the rule `failed` (`interrupted` after ten minutes) so you can check the market by
hand. `AutoMarketWriter` exposes exactly five writes: list, accept an offer, bid, pay a
clause, raise your own clause. It cannot activate shields.

## Worker and deployment

`fantasy-auto-market-worker` runs from the API image as the `auto-market-worker` Compose
service, separately from HTTP requests. Every 30 seconds it reads due leagues (at most 100)
and evaluates at most two concurrently; errors are logged without provider detail. It needs
`SCOUTING_DATABASE_URL` (or `AUTO_MARKET_DATABASE_URL`), `AUTH_INTERNAL_BASE_URL` and
`AUTO_MARKET_SERVICE_TOKEN`, and refuses to start without the token. Only Auth and the worker
hold that token; the HTTP API does not. The token must differ from `INTERNAL_SERVICE_TOKEN`
and `SCOUTING_SERVICE_TOKEN`; Auth refuses to start in production otherwise.

### Deploying a new kind of rule

An API or worker image from before `raise` and `unlock` cannot read those rules: one of them fails
the whole pass of its league, ordinary rules included. Deploy the API and the worker
together, before the frontend that offers the options.

Cancelling the rules is not enough before a rollback: the older API also reads the history. Put the
older frontend back first so nobody arms another one, stop the worker, back up `fantasy_app`, and
delete them. This also deletes their attempts and cannot be undone without the backup:

```sql
DELETE FROM auto_market_rules WHERE side = 'raise' OR trigger_kind = 'unlock';
```

### Audit trail

Each tick is a root trace span (`AutoMarketTick.tick`) with one INFO line. Every write the
worker attempts for an armed rule adds one `AutoMarketExecutor._write` span and one INFO line
on the `fantasy_api.audit.auto_market` logger:

```text
auto_market_write rule=41 action=bid claim=won outcome=ok
```

| Field | Values |
|-------|--------|
| `action` | `list`, `accept_offer`, `bid`, `pay_clause`, `raise_clause` |
| `claim` | `won`, or `lost` when another pass already claimed the rule (nothing is written) |
| `outcome` | `ok`, `failed` (recorded, not retried), `released` (401/429 before any write, claim handed back), `unknown` (unexpected error, recorded and never retried), `skipped` (claim lost) |

The same fields are span attributes (`auto_market.rule_id`, `auto_market.action`,
`auto_market.claim`, `auto_market.outcome`). Amounts, player names, bearers and upstream bodies
are never logged. The audit runs after the claim and the write have finished. It never changes
their order, never retries, and a failure inside it is ignored. On SIGTERM the worker cancels
its loop, closes the container, and flushes spans and logs before it exits.

When the last live rule of a league ends by itself (executed, failed, expired), the worker
stops reading that league and forgets the grant id. The Auth grant itself can only be revoked
with your JWT, so it lapses after 30 days unless you cancel the rule, delete the account,
unlink LaLiga or arm another rule. See the
[upgrade steps](../../../infra/gcp/README.md#upgrading-an-existing-installation-for-automatic-market-rules).
