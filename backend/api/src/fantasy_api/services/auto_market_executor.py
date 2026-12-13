"""Evaluate live rules and perform only the writes each one was confirmed for."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

import httpx
from fantasy_observability import TracedService, annotate

from fantasy_api.clients.scouting_auth import ScoutingAuthClient
from fantasy_api.domain.errors import ApiError, NeedsReauthError, NotFoundError, UpstreamError
from fantasy_api.repositories.auto_market import AutoMarketRepository, LiveRule
from fantasy_api.repositories.auto_market_sources import AutoMarketSources
from fantasy_api.repositories.auto_market_writer import AutoMarketWriter
from fantasy_api.schemas.auto_market import AutoRule
from fantasy_api.schemas.leagues import FantasyLeague, TeamDetail
from fantasy_api.schemas.market import MarketListing, MarketSnapshot
from fantasy_api.schemas.players import LeaguePlayer
from fantasy_api.services.auto_market_rules import (
    MAX_SQUAD_PLAYERS,
    accept_floor,
    best_offer,
    bid_amount,
    bid_limit,
    clause_limit,
    listing_price,
    raised_clause,
    threshold_reached,
)

CHECK_INTERVAL = timedelta(minutes=5)
LISTED_INTERVAL = timedelta(minutes=1)
INTERRUPTED_AFTER = timedelta(minutes=10)
LISTING_GRACE = timedelta(minutes=10)
UNLOCK_MARGIN = timedelta(seconds=5)
# Early enough for a few retries after a rate limit, and still just before the unlock.
RAISE_LEAD = timedelta(minutes=15)
OFFICIAL_LISTING = ("marketPlayerLeague", "market_player")
MAX_BACKOFF_SECONDS = 3600

logger = logging.getLogger(__name__)
audit_logger = logging.getLogger("fantasy_api.audit.auto_market")


def _audit(rule_id: int, action: str, claim: str, outcome: str) -> None:
    """Record one armed-rule write on the running span and in one audit line; never raise."""
    try:
        annotate(
            {
                "auto_market.rule_id": rule_id,
                "auto_market.action": action,
                "auto_market.claim": claim,
                "auto_market.outcome": outcome,
            }
        )
        audit_logger.info(
            "auto_market_write rule=%s action=%s claim=%s outcome=%s",
            rule_id,
            action,
            claim,
            outcome,
        )
    except Exception:  # noqa: S110 - observability must never stop a tick
        pass


def failure_reason(stage: str, exc: Exception) -> str:
    """Describe a failure without secrets: the pass step, the error category and its status.

    Args:
        stage: Step the pass stopped at: ``grant``, ``league`` or ``rules``.
        exc: The error that stopped it. Only its type, category and status are read, never a
            provider body or a token.

    Returns:
        A short stable code such as ``rules:fantasy_error:429``.
    """
    if isinstance(exc, UpstreamError):
        status = exc.provider_status or exc.status_code
        return f"{stage}:{exc.category}:{status if status is not None else 'none'}"
    if isinstance(exc, NeedsReauthError):
        return f"{stage}:needs_reauth"
    if isinstance(exc, NotFoundError):
        return f"{stage}:not_found"
    return f"{stage}:network:{type(exc).__name__}"


@dataclass
class PassProgress:
    """The step a pass has reached, so a failure can say where it stopped."""

    stage: str = "grant"


@dataclass
class PassContext:
    """Reads shared by every rule in one league pass, fetched at most once."""

    bearer: str
    league: str
    membership: FantasyLeague
    now: datetime
    sources: AutoMarketSources
    next_check: datetime
    degraded: bool = False
    error: str | None = None
    _market: MarketSnapshot | None = None
    _team: TeamDetail | None = None
    _cards: dict[str, LeaguePlayer] = field(default_factory=dict)

    @property
    def own_team_id(self) -> str:
        """Return the caller's team id from authenticated membership."""
        assert self.membership.team is not None and self.membership.team.id is not None
        return str(self.membership.team.id)

    @property
    def own_manager(self) -> str | None:
        """Return the caller's manager id when the membership response carries it."""
        team = self.membership.team
        manager = team.manager if team else None
        return str(manager.id) if manager is not None and manager.id is not None else None

    async def market(self) -> MarketSnapshot:
        """Read the market once per pass."""
        if self._market is None:
            self._market = await self.sources.market(self.bearer, self.league)
        return self._market

    async def team(self) -> TeamDetail:
        """Read the caller's roster once per pass."""
        if self._team is None:
            self._team = await self.sources.team(self.bearer, self.league, self.own_team_id)
        return self._team

    async def card(self, player: str) -> LeaguePlayer:
        """Read each player card once per pass."""
        if player not in self._cards:
            self._cards[player] = await self.sources.card(self.bearer, self.league, player)
        return self._cards[player]

    def wake_before(self, moment: datetime) -> None:
        """Schedule the next pass no later than ``moment``."""
        self.next_check = max(self.now + timedelta(seconds=30), min(self.next_check, moment))

    async def owns(self, card: LeaguePlayer, player: str) -> bool:
        """Whether the caller owns the player, falling back to the roster without a manager id."""
        if self.own_manager is not None:
            return self.owner_of(card) == self.own_manager
        roster = (await self.team()).players or []
        return any(slot.player_master and slot.player_master.id == player for slot in roster)

    async def holds_entry(self, card: LeaguePlayer, player: str, entry: str | None) -> bool:
        """Whether ``entry`` is the squad entry of ``player``.

        The league card does not always carry ``playerTeamId``; the roster then confirms it.
        """
        if card.player_team_id is not None:
            return card.player_team_id == entry
        roster = (await self.team()).players or []
        return any(
            slot.player_team_id == entry
            and slot.player_master is not None
            and slot.player_master.id == player
            for slot in roster
        )

    async def own_clause(
        self, card: LeaguePlayer, entry: str | None
    ) -> tuple[int | None, datetime | None]:
        """Return the clause and unlock time of an own entry, from its card or else the roster."""
        clause, locked = card.buyout_clause, card.buyout_clause_locked_end_time
        if clause is None or locked is None:
            roster = (await self.team()).players or []
            slot = next((each for each in roster if each.player_team_id == entry), None)
            if slot is not None:
                clause = slot.buyout_clause if clause is None else clause
                locked = locked or slot.buyout_clause_locked_end_time
        return clause, parse_instant(locked)

    def team_changed(self) -> None:
        """Forget the roster after a write, so the next rule sees the cash that is left."""
        self._team = None

    def owner_of(self, card: LeaguePlayer) -> str | None:
        """Return the card's manager id, if the card carries one."""
        manager = card.manager_id or (card.manager.id if card.manager else None)
        return str(manager) if manager is not None else None


def parse_instant(value: str | None) -> datetime | None:
    """Parse an upstream timestamp; a value without a timezone is never trusted."""
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment.astimezone(UTC) if moment.tzinfo else None


class AutoMarketExecutor(TracedService):
    """Run bounded passes; a rule performs at most one write per pass, claimed before it is sent."""

    __traced__ = ("evaluate", "_write")

    def __init__(
        self,
        repository: AutoMarketRepository,
        sources: AutoMarketSources,
        writer: AutoMarketWriter,
        grants: ScoutingAuthClient,
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._repository = repository
        self._sources = sources
        self._writer = writer
        self._grants = grants
        self._clock = clock

    async def evaluate(self, owner: str, league: str) -> None:
        """Perform one pass for a due league and store its health."""
        now = self._clock()
        async with self._repository.session(owner) as session:
            state = await session.league(league)
            if not state or state["status"] not in ("active", "degraded"):
                return
            if state["next_check"] > now:
                return
            rules = await session.live_rules(league)
            if not rules or not state["grant_id"]:
                await session.deactivate_if_idle(league)
                return
            grant, failures = state["grant_id"], state["failures"]
        backoff = timedelta(seconds=min(MAX_BACKOFF_SECONDS, 300 * 2 ** min(failures, 4)))
        if any(each.rule.trigger_kind == "unlock" and each.rule.state == "armed" for each in rules):
            # The failed pass may not know the unlock date: a longer wait could miss it.
            backoff = min(backoff, CHECK_INTERVAL)
        context: PassContext | None = None
        progress = PassProgress()
        try:
            for refresh in (False, True):
                try:
                    context = await self._pass(owner, league, grant, now, refresh, progress)
                    break
                except UpstreamError as exc:
                    if exc.status_code != 401 or refresh:
                        raise
        except NeedsReauthError as exc:
            await self._fail(owner, league, "needs_reauth", now, progress, exc)
            return
        except UpstreamError as exc:
            if exc.status_code == 401:
                await self._fail(owner, league, "needs_reauth", now, progress, exc)
            else:
                await self._fail(owner, league, "degraded", now + backoff, progress, exc)
            return
        except NotFoundError as exc:
            await self._fail(owner, league, "not_member", now, progress, exc)
            return
        except httpx.HTTPError as exc:
            # A timeout or dropped connection: back off like any other unavailable read.
            await self._fail(owner, league, "degraded", now + backoff, progress, exc)
            return
        assert context is not None
        status = "degraded" if context.degraded else "active"
        await self._health(
            owner,
            league,
            status,
            context.next_check,
            not context.degraded,
            error=context.error if context.degraded else None,
        )

    async def _pass(
        self,
        owner: str,
        league: str,
        grant: str,
        now: datetime,
        refresh: bool,
        progress: PassProgress,
    ) -> PassContext:
        """Redeem the grant, read the league once and walk every live rule."""
        progress.stage = "grant"
        bearer = await self._grants.redeem(grant, league, retry_unauthorized=refresh)
        progress.stage = "league"
        membership = await self._sources.membership(bearer, league)
        context = PassContext(bearer, league, membership, now, self._sources, now + CHECK_INTERVAL)
        progress.stage = "rules"
        async with self._repository.session(owner) as session:
            rules = await session.live_rules(league)
        for item in rules:
            await self._rule(owner, item, context)
        return context

    async def _fail(
        self,
        owner: str,
        league: str,
        status: str,
        next_check: datetime,
        progress: PassProgress,
        exc: Exception,
    ) -> None:
        """Log and store why a pass stopped; the reason never carries a token or a body."""
        reason = failure_reason(progress.stage, exc)
        # Our own error messages are fixed strings; other exceptions may quote a URL.
        detail = str(exc) if isinstance(exc, ApiError) else type(exc).__name__
        logger.warning(
            "auto_market_pass_failed league=%s status=%s reason=%s detail=%s",
            league,
            status,
            reason,
            detail,
        )
        await self._health(owner, league, status, next_check, False, error=reason)

    async def _health(
        self,
        owner: str,
        league: str,
        status: str,
        next_check: datetime,
        success: bool,
        *,
        error: str | None = None,
    ) -> None:
        async with self._repository.session(owner) as session:
            await session.health(league, status, next_check, success, error=error)
            if status == "active":
                await session.deactivate_if_idle(league)

    async def _rule(self, owner: str, item: LiveRule, context: PassContext) -> None:
        """Route one rule; a failure of one rule never blocks the others."""
        rule = item.rule
        if rule.state == "executing":
            if item.claimed_at and context.now - item.claimed_at > INTERRUPTED_AFTER:
                await self._finish(owner, item, "failed", "skip", "failed", "interrupted")
            return
        # A list-only rule keeps listing while ``listed``, so its deadline still applies there.
        expirable = rule.state == "armed" or (
            rule.state == "listed" and rule.trigger_kind == "none"
        )
        if expirable and rule.expires_at and rule.expires_at <= context.now:
            await self._finish(owner, item, "expired", "expire", "skipped", "deadline_passed")
            return
        try:
            if rule.side == "raise":
                await self._raise_clause(owner, item, context)
            elif rule.side == "sell":
                await self._sell(owner, item, context)
            elif rule.target == "clause":
                await self._buy_clause(owner, item, context)
            else:
                await self._buy_market(owner, item, context)
        except (UpstreamError, NotFoundError) as exc:
            if isinstance(exc, UpstreamError) and exc.status_code in (401, 429):
                raise
            context.degraded = True
            context.error = failure_reason("rules", exc)
            logger.warning(
                "auto_market_rule_read_failed league=%s rule=%s reason=%s detail=%s",
                context.league,
                rule.id,
                context.error,
                exc,
            )
            await self._note(owner, item, "skip", "skipped", "snapshot_unavailable")

    # ---- Sell ---- #

    async def _sell(self, owner: str, item: LiveRule, context: PassContext) -> None:
        rule = item.rule
        card = await context.card(rule.player_id)
        owned = await context.owns(card, rule.player_id)
        same_entry = await context.holds_entry(card, rule.player_id, rule.player_team_id)
        if rule.state == "listed":
            await self._listed(owner, item, context, owned and same_entry)
            return
        if not (owned and same_entry):
            await self._finish(owner, item, "failed", "skip", "failed", "left_squad")
            return
        value = card.player_master.market_value if card.player_master else None
        if not value:
            return
        if rule.trigger_kind == "unlock":
            _, unlock = await context.own_clause(card, rule.player_team_id)
            lead = timedelta(hours=rule.hours_before or 0)
            if not await self._unlocks_within(owner, item, context, unlock, lead):
                return
        elif not rule.list_now and not threshold_reached("sell", rule.threshold_amount, value):
            return
        price = listing_price(rule.threshold_amount, rule.price_mode, value)
        floor = self._floor(rule, price, value)
        assert rule.player_team_id is not None
        if await self._on_market(rule, context):
            await self._already_listed(owner, item, context, price, floor)
            return
        await self._write(
            owner,
            item,
            context,
            "list",
            price,
            lambda: self._writer.list_player(
                context.bearer, context.league, rule.player_team_id, price
            ),
            "listed",
            listed_price=price,
            accept_floor=floor,
        )
        self._watch_offers(rule, context)

    async def _already_listed(
        self, owner: str, item: LiveRule, context: PassContext, price: int, floor: int | None
    ) -> None:
        """Adopt a listing the manager already placed instead of creating a second one."""

        async def adopt() -> None:
            """No upstream write: the player is already on the market."""

        await self._write(
            owner,
            item,
            context,
            "skip",
            price,
            adopt,
            "listed",
            listed_price=price,
            accept_floor=floor,
        )
        self._watch_offers(item.rule, context)

    async def _listed(
        self, owner: str, item: LiveRule, context: PassContext, still_ours: bool
    ) -> None:
        rule = item.rule
        self._watch_offers(rule, context)
        if not still_ours:
            await self._finish(owner, item, "executed", "skip", "ok", "left_squad")
            return
        if rule.trigger_kind != "none" and await self._accept_offer(owner, item, context):
            return
        listed_at = rule.listed_at or context.now
        if context.now - listed_at > LISTING_GRACE and not await self._on_market(rule, context):
            await self._relist(owner, item, context)

    async def _accept_offer(self, owner: str, item: LiveRule, context: PassContext) -> bool:
        """Accept the best offer at or above the stored floor; return whether one qualified."""
        rule = item.rule
        assert rule.player_team_id is not None and rule.accept_floor is not None
        offers = await self._sources.offers(context.bearer, context.league, rule.player_team_id)
        offer = best_offer(offers, rule.accept_floor)
        if offer is None or offer.money is None:
            return False
        await self._write(
            owner,
            item,
            context,
            "accept_offer",
            offer.money,
            lambda: self._writer.accept_offer(
                context.bearer,
                context.league,
                str(offer.market_id),
                str(offer.id),
                offer.money or 0,
            ),
            "executed",
        )
        return True

    async def _relist(self, owner: str, item: LiveRule, context: PassContext) -> None:
        """Put the player back on the market after a listing lapsed without an accepted offer."""
        rule = item.rule
        assert rule.player_team_id is not None
        card = await context.card(rule.player_id)
        value = card.player_master.market_value if card.player_master else None
        if not value:
            return
        price = listing_price(rule.threshold_amount, rule.price_mode, value)
        floor = self._floor(rule, price, value)
        await self._write(
            owner,
            item,
            context,
            "list",
            price,
            lambda: self._writer.list_player(
                context.bearer, context.league, rule.player_team_id, price
            ),
            "listed",
            listed_price=price,
            accept_floor=floor,
        )

    @staticmethod
    def _floor(rule: AutoRule, price: int, value: int) -> int | None:
        """Lowest offer the rule accepts; ``None`` for a list-only rule, which accepts none."""
        if rule.trigger_kind == "none":
            return None
        return min(price, accept_floor(rule.threshold_amount, rule.price_mode, value))

    @staticmethod
    def _watch_offers(rule: AutoRule, context: PassContext) -> None:
        """Come back soon while an offer may need accepting; list-only rules wait for none."""
        if rule.trigger_kind != "none":
            context.wake_before(context.now + LISTED_INTERVAL)

    async def _on_market(self, rule: AutoRule, context: PassContext) -> bool:
        """Whether a manager listing of this player is still open on the market."""
        market = await context.market()
        return any(
            listing.player_master
            and listing.player_master.id == rule.player_id
            and listing.discr not in OFFICIAL_LISTING
            and listing.direct_offer is not True
            and not self._listing_closed(listing, context.now)
            for listing in market.market_players or []
        )

    async def _unlocks_within(
        self,
        owner: str,
        item: LiveRule,
        context: PassContext,
        unlock: datetime | None,
        lead: timedelta,
    ) -> bool:
        """Whether an own-player rule may act: ``lead`` has started, else wake in time.

        A rule armed before the unlock expires with it; one armed afterwards acts at once.
        """
        if unlock is None:
            await self._note(owner, item, "skip", "skipped", "unlock_unknown")
            return False
        if item.rule.armed_at < unlock <= context.now:
            await self._finish(owner, item, "expired", "expire", "skipped", "protection_ended")
            return False
        if unlock - lead > context.now:
            context.wake_before(unlock - lead)
            return False
        return True

    # ---- Raise ---- #

    async def _raise_clause(self, owner: str, item: LiveRule, context: PassContext) -> None:
        """Raise an own clause once, just before its protection ends."""
        rule = item.rule
        assert rule.player_team_id is not None and rule.trigger_percent is not None
        card = await context.card(rule.player_id)
        if not (
            await context.owns(card, rule.player_id)
            and await context.holds_entry(card, rule.player_id, rule.player_team_id)
        ):
            await self._finish(owner, item, "failed", "skip", "failed", "left_squad")
            return
        if not self._clauses_enabled(context):
            await self._note(owner, item, "skip", "skipped", "clauses_disabled")
            return
        clause, unlock = await context.own_clause(card, rule.player_team_id)
        if not await self._unlocks_within(owner, item, context, unlock, RAISE_LEAD):
            return
        if not clause or clause <= 0:
            await self._note(owner, item, "skip", "skipped", "clause_unknown")
            return
        raised = raised_clause(clause, rule.trigger_percent)
        money = (await context.team()).team_money
        # Fantasy's charge for a raise is unverified; the full increase is the most it can cost.
        if money is None or raised - clause > money:
            reason = "balance_unavailable" if money is None else "insufficient_funds"
            await self._note(owner, item, "skip", "skipped", reason, raised)
            return
        await self._write(
            owner,
            item,
            context,
            "raise_clause",
            raised,
            lambda: self._writer.raise_clause(
                context.bearer, context.league, rule.player_team_id, raised
            ),
            "executed",
        )
        context.team_changed()

    # ---- Buy ---- #

    async def _buy_market(self, owner: str, item: LiveRule, context: PassContext) -> None:
        rule = item.rule
        assert rule.max_spend is not None
        market = await context.market()
        listings = [
            listing
            for listing in market.market_players or []
            if listing.player_master
            and listing.player_master.id == rule.player_id
            and listing.direct_offer is not True
            and listing.id is not None
        ]
        if any(listing.bid is not None for listing in listings):
            await self._note(owner, item, "skip", "skipped", "already_bid")
            return
        open_listings = [each for each in listings if not self._listing_closed(each, context.now)]
        if not open_listings:
            return
        listing = open_listings[0]
        card = await context.card(rule.player_id)
        if await context.owns(card, rule.player_id):
            await self._finish(owner, item, "failed", "skip", "failed", "already_owned")
            return
        value = (listing.player_master.market_value if listing.player_master else None) or (
            card.player_master.market_value if card.player_master else None
        )
        if not value or not threshold_reached("buy", rule.threshold_amount, value):
            return
        amount = bid_amount(rule.threshold_amount, rule.price_mode, rule.bid_amount, value)
        if amount > rule.max_spend:
            await self._note(owner, item, "skip", "skipped", "over_max_spend", amount)
            return
        team = await context.team()
        active_bids = sum(1 for each in market.market_players or [] if each.bid is not None)
        reason = self._affordable(team, amount, active_bids, bids=True)
        if reason:
            await self._note(owner, item, "skip", "skipped", reason, amount)
            return
        await self._write(
            owner,
            item,
            context,
            "bid",
            amount,
            lambda: self._writer.place_bid(context.bearer, context.league, str(listing.id), amount),
            "executed",
        )

    async def _buy_clause(self, owner: str, item: LiveRule, context: PassContext) -> None:
        rule = item.rule
        assert rule.player_team_id is not None
        card = await context.card(rule.player_id)
        if context.owner_of(card) is None:
            return
        if await context.owns(card, rule.player_id):
            await self._finish(owner, item, "failed", "skip", "failed", "already_owned")
            return
        if card.player_team_id is None:
            # The card does not always carry the entry: unknown is not a change of owner.
            await self._note(owner, item, "skip", "skipped", "snapshot_unavailable")
            return
        if card.player_team_id != rule.player_team_id:
            await self._finish(owner, item, "failed", "skip", "failed", "ownership_changed")
            return
        value = card.player_master.market_value if card.player_master else None
        at_unlock = rule.trigger_kind == "unlock"
        if not value or not (at_unlock or threshold_reached("buy", rule.threshold_amount, value)):
            return
        unlock = parse_instant(card.buyout_clause_locked_end_time)
        if unlock is None:
            await self._note(owner, item, "skip", "skipped", "unlock_unknown")
            return
        if unlock > context.now:
            context.wake_before(unlock + UNLOCK_MARGIN)
            return
        if not self._clauses_enabled(context):
            await self._note(owner, item, "skip", "skipped", "clauses_disabled")
            return
        clause = card.buyout_clause or 0
        if clause <= 0:
            await self._note(owner, item, "skip", "skipped", "clause_unknown")
            return
        shielded = card.is_shielded
        if shielded is None:
            shielded = await self._sources.shield(
                context.bearer, context.league, rule.player_team_id
            )
        if shielded is not False:
            await self._note(owner, item, "skip", "skipped", "shield_active_or_unknown", clause)
            return
        limit = clause_limit(value, rule.trigger_percent) if at_unlock else rule.max_spend
        if limit is not None and clause > limit:
            reason = "over_market_limit" if at_unlock else "over_max_spend"
            await self._note(owner, item, "skip", "skipped", reason, clause)
            return
        team = await context.team()
        reason = self._affordable(team, clause, 0, bids=False)
        if reason:
            await self._note(owner, item, "skip", "skipped", reason, clause)
            return
        await self._write(
            owner,
            item,
            context,
            "pay_clause",
            clause,
            lambda: self._writer.pay_clause(
                context.bearer, context.league, rule.player_team_id, clause
            ),
            "executed",
        )
        context.team_changed()

    @staticmethod
    def _clauses_enabled(context: PassContext) -> bool:
        config = context.membership.config
        return bool(config and config.features and config.features.buyout_clause is True)

    @staticmethod
    def _listing_closed(listing: MarketListing, now: datetime) -> bool:
        expires = parse_instant(listing.expiration_date)
        return expires is not None and expires <= now

    @staticmethod
    def _affordable(team: TeamDetail, amount: int, active_bids: int, *, bids: bool) -> str | None:
        """Return why a spend is not allowed, or ``None`` when cash and squad room allow it."""
        count = team.players_number if team.players_number is not None else len(team.players or [])
        if team.team_money is None or (bids and team.team_value is None):
            return "balance_unavailable"
        if count + active_bids >= MAX_SQUAD_PLAYERS:
            return "squad_full"
        limit = bid_limit(team.team_money, team.team_value or 0) if bids else team.team_money
        return None if amount <= limit else "insufficient_funds"

    # ---- Persistence ---- #

    async def _note(
        self,
        owner: str,
        item: LiveRule,
        action: str,
        outcome: str,
        reason: str,
        amount: int | None = None,
    ) -> None:
        async with self._repository.session(owner) as session:
            await session.note(
                item.rule.id, item.version, action, outcome, amount=amount, reason=reason
            )

    async def _finish(
        self,
        owner: str,
        item: LiveRule,
        state: str,
        action: str,
        outcome: str,
        reason: str,
    ) -> None:
        async with self._repository.session(owner) as session:
            await session.finish(item.rule.id, item.version, state, action, outcome, reason=reason)

    async def _write(
        self,
        owner: str,
        item: LiveRule,
        context: PassContext,
        action: str,
        amount: int,
        call: Callable[[], Awaitable[None]],
        success_state: str,
        *,
        listed_price: int | None = None,
        accept_floor: int | None = None,
    ) -> None:
        """Claim, write once, record. A lost claim, or an unknown result, never retries."""
        rule = item.rule
        async with self._repository.session(owner) as session:
            if not await session.claim(rule.id, rule.state, item.version):
                _audit(rule.id, action, "lost", "skipped")
                return
        claimed = item.version + 1
        try:
            await call()
        except (UpstreamError, NeedsReauthError) as exc:
            # 401 and 429 are refused before anything is written, so the claim is handed back.
            definitive = isinstance(exc, NeedsReauthError) or exc.status_code in (401, 429)
            async with self._repository.session(owner) as session:
                if definitive:
                    await session.release(rule.id, rule.state, claimed)
                else:
                    category = getattr(exc, "category", "upstream_error")
                    await session.finish(
                        rule.id, claimed, "failed", action, "failed", amount=amount, reason=category
                    )
            _audit(rule.id, action, "won", "released" if definitive else "failed")
            if definitive:
                raise
            return
        except Exception:
            # Anything else leaves the outcome unknown: record it, never retry the write.
            async with self._repository.session(owner) as session:
                await session.finish(
                    rule.id,
                    claimed,
                    "failed",
                    action,
                    "failed",
                    amount=amount,
                    reason="interrupted",
                )
            _audit(rule.id, action, "won", "unknown")
            return
        async with self._repository.session(owner) as session:
            await session.finish(
                rule.id,
                claimed,
                success_state,
                action,
                "ok",
                amount=amount,
                listed_price=listed_price,
                accept_floor=accept_floor,
            )
        _audit(rule.id, action, "won", "ok")
