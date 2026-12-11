"""Best-first formation search with admissible bounds and truthful interruption."""

import heapq
import random
import time
from datetime import datetime
from decimal import Decimal
from itertools import count, cycle
from threading import Event
from typing import NamedTuple

from fantasy_observability import traced

from fantasy_api.domain.lineup_builder.formations import FormationSpec
from fantasy_api.domain.lineup_builder.planning import (
    plan_trades,
    purchase_cost,
    sale_proceeds,
    sale_routes,
)
from fantasy_api.schemas.lineup_builder import BuildPreferences, Candidate, ScoredPlayer, TargetWeek


class _SearchState(NamedTuple):
    """Named partial lineup carried by the best-first search heap."""

    source_group: str
    formation: str
    buckets: tuple[tuple[ScoredPlayer, ...], ...]
    remaining: tuple[int, ...]
    offsets: tuple[int, ...]
    selected: tuple[ScoredPlayer, ...]
    score: Decimal


def _upper_bound(
    buckets: tuple[tuple[ScoredPlayer, ...], ...],
    remaining: tuple[int, ...],
    offsets: tuple[int, ...],
    selected: tuple[ScoredPlayer, ...],
    score: Decimal,
    source: str,
    max_external: int | None = None,
) -> Decimal | None:
    """Bound a completion by its required acquisition source and remaining purchase slots."""
    upper = score
    penalties: list[Decimal] = []
    needs_source = source != "owned" and not any(p.source == source for p in selected)
    for bucket, amount, start in zip(buckets, remaining, offsets, strict=True):
        if not amount:
            continue
        choices = bucket[start : start + amount]
        if len(choices) < amount:
            return None
        upper += sum((p.lineup_score for p in choices), Decimal(0))
        if needs_source:
            if any(p.source == source for p in choices):
                penalties.append(Decimal(0))
            else:
                alternative = next((p for p in bucket[start:] if p.source == source), None)
                if alternative is not None:
                    penalties.append(alternative.lineup_score - choices[-1].lineup_score)
    if needs_source:
        if not penalties:
            return None
        upper += max(penalties)
    if max_external is None or source == "owned" or max_external >= sum(remaining):
        return upper
    if max_external < int(needs_source):
        return None
    # Bound score gains by the remaining acquisition slots, rather than assuming
    # every position can be filled with a higher-scoring external player.
    capped_upper = score
    required_external = 0
    gains: list[Decimal] = []
    for bucket, amount, start in zip(buckets, remaining, offsets, strict=True):
        if not amount:
            continue
        owned = [p for p in bucket[start:] if p.source == "owned"][:amount]
        external = [p for p in bucket[start:] if p.source != "owned"][:amount]
        required = amount - len(owned)
        if len(external) < required:
            return None
        required_external += required
        capped_upper += sum((p.lineup_score for p in owned + external[:required]), Decimal(0))
        gains.extend(
            purchase.lineup_score - retained.lineup_score
            for purchase, retained in zip(external[required:], reversed(owned), strict=False)
        )
    if required_external > max_external:
        return None
    capped_upper += sum(
        heapq.nlargest(max_external - required_external, (gain for gain in gains if gain > 0)),
        Decimal(0),
    )
    return min(upper, capped_upper)


def _improves_replaced(
    candidate: Candidate, baseline: Candidate | None, owned: list[ScoredPlayer]
) -> bool:
    """Require every external starter to outscore the owned player it displaces.

    Externals are paired, strongest first, with the owned starters of the same position that the
    best owned XI in this formation fields and this XI drops. Without such an owned XI, each
    external starter must beat the weakest owned player of their position.
    """
    for position in range(1, 5):
        external = sorted(
            (
                p.lineup_score
                for p in candidate.starters
                if p.position == position and p.source != "owned"
            ),
            reverse=True,
        )
        if not external:
            continue
        if baseline is None:
            weakest = min((p.lineup_score for p in owned if p.position == position), default=None)
            if weakest is not None and external[-1] <= weakest:
                return False
            continue
        kept = {p.player_id for p in candidate.starters}
        displaced = sorted(
            (
                p.lineup_score
                for p in baseline.starters
                if p.position == position and p.player_id not in kept
            ),
            reverse=True,
        )
        if any(new <= old for new, old in zip(external, displaced, strict=False)):
            return False
    return True


@traced(level="DEBUG", layer="domain")
def search_candidates(
    players: list[ScoredPlayer],
    owned: list[ScoredPlayer],
    cash: int,
    preferences: BuildPreferences,
    formations: list[str],
    target: TargetWeek,
    now: datetime,
    seed: int,
    *,
    reserved_squad_slots: int = 0,
    max_states: int = 100_000,
    max_seconds: float = 3.0,
    cancelled: Event | None = None,
) -> tuple[list[Candidate], bool, int]:
    """Explore all relevant choices without arbitrary positional pool truncation.

    Args:
        players: Eligible source-filtered player pool.
        owned: Whole current roster, including retained bench.
        cash: Verified current cash; when negative, purchases must be funded by sales.
        preferences: Mandatory IDs, trade permissions and output limit.
        formations: Verified supported tactics.
        target: Target round deadlines.
        now: Snapshot instant.
        seed: Reproducible final tie-breaking seed.
        max_states: Bound on CPU work.
        max_seconds: Bound on elapsed search time.

    Returns:
        Ranked candidates, proof of search completeness and states evaluated.
    """
    mandatory = set(preferences.mandatory_player_ids)
    rng = random.Random(seed)
    results: list[Candidate] = []
    states = 0
    deadline = time.monotonic() + max_seconds
    serial = count()
    sources = ["owned"] + [
        source
        for source in ("market", "opponents")
        if preferences.allow_buying and any(p.source == source for p in players)
    ]
    lanes = {source: source for source in sources}
    lanes.update({f"{source}_comparison": source for source in sources[1:]})
    heaps = {lane: [] for lane in lanes}
    queue_results: dict[str, list[Candidate]] = {lane: [] for lane in lanes}
    formation_specs = {code: FormationSpec.parse(code) for code in formations}
    turns = cycle(heaps)
    truncated = False
    routes = sale_routes(owned, set(), preferences, now, target)
    salable = [p for p, _ in routes]
    proceeds = {p.player_id: sale_proceeds(p, method) for p, method in routes}
    salable_ids = set(proceeds)
    owned_value = sum(p.market_value for p in owned)

    def purchase_capacity(selected: tuple[ScoredPlayer, ...]) -> int:
        """Count acquisition slots after every still-possible eligible bench sale."""
        ids = {p.player_id for p in selected}
        return (
            24
            - len(owned)
            - reserved_squad_slots
            + len(salable_ids - ids)
            - sum(p.source != "owned" for p in selected)
        )

    def financially_possible(
        selected: tuple[ScoredPlayer, ...],
        buckets: tuple[tuple[ScoredPlayer, ...], ...] = (),
        remaining: tuple[int, ...] = (),
        offsets: tuple[int, ...] = (),
    ) -> bool:
        """Reject only partial selections that even optimistic sales and debt cannot finance."""
        ids = {p.player_id for p in selected}
        available_sales = [p for p in salable if p.player_id not in ids]
        purchases = [p for p in selected if p.source != "owned"]
        # Keeping a salable owned player consumes their potential sale proceeds.
        # Each position must still be filled after the purchases already selected.
        completion_cost = sum(
            sum(
                heapq.nsmallest(
                    amount,
                    (
                        (purchase_cost(p) if p.source != "owned" else proceeds.get(p.player_id, 0))
                        for p in bucket[start:]
                    ),
                )
            )
            for bucket, amount, start in zip(buckets, remaining, offsets, strict=True)
            if amount
        )
        spend = sum(purchase_cost(p) for p in purchases) + completion_cost
        # Purchase estimates never undercut market value, so the final squad value (and the
        # 20% debt allowance on it) is at most the owned value plus everything spent.
        allowance = (owned_value + spend) // 5
        income = max(cash, 0) + sum(proceeds[p.player_id] for p in available_sales)
        # Clauses are paid from cash alone, so debt never finances them.
        clauses = sum(purchase_cost(p) for p in purchases if p.acquisition_method == "clause")
        return (
            spend <= income + allowance
            and clauses <= income
            and len(owned) + reserved_squad_slots + len(purchases) - len(available_sales) <= 24
        )

    for lane, group in lanes.items():
        heap = heaps[lane]
        pool = [p for p in players if group != "owned" or p.source == "owned"]
        if mandatory - {p.player_id for p in pool}:
            continue
        mandatory_players = tuple(p for p in pool if p.player_id in mandatory)
        required_sets = [mandatory_players]
        if lane != group:
            # Compare one source addition plus mandatory players against the owned squad.
            # These lanes share the budget with the unrestricted multi-purchase search.
            if not any(p.source == group for p in mandatory_players):
                required_sets = [
                    mandatory_players + (p,)
                    for p in pool
                    if p.source == group and p.player_id not in mandatory
                ]
            pool = [p for p in pool if p.source == "owned"]
        for required in required_sets:
            if not financially_possible(required):
                continue
            required_ids = {p.player_id for p in required}
            for formation_code in formations:
                formation = formation_specs[formation_code]
                remaining = tuple(
                    formation.capacities[pos - 1] - sum(p.position == pos for p in required)
                    for pos in range(1, 5)
                )
                if min(remaining) < 0:
                    continue
                buckets = tuple(
                    tuple(
                        sorted(
                            (
                                p
                                for p in pool
                                if p.position == pos and p.player_id not in required_ids
                            ),
                            key=lambda p: (-p.lineup_score, p.player_id),
                        )
                    )
                    for pos in range(1, 5)
                )
                if any(len(bucket) < n for bucket, n in zip(buckets, remaining, strict=True)):
                    continue
                score = sum((p.lineup_score for p in required), Decimal(0))
                upper = _upper_bound(
                    buckets,
                    remaining,
                    (0, 0, 0, 0),
                    required,
                    score,
                    group,
                    purchase_capacity(required) if lane == group else None,
                )
                if upper is None or not financially_possible(
                    required, buckets, remaining, (0, 0, 0, 0)
                ):
                    continue
                heapq.heappush(
                    heap,
                    (
                        -upper,
                        sum(remaining),
                        next(serial),
                        _SearchState(
                            group,
                            formation.code,
                            buckets,
                            remaining,
                            (0, 0, 0, 0),
                            required,
                            score,
                        ),
                    ),
                )
    while (
        any(heaps.values())
        and states < max_states
        and time.monotonic() < deadline
        and (cancelled is None or not cancelled.is_set())
    ):
        lane = next(turns)
        if not heaps[lane]:
            continue
        heap = heaps[lane]
        neg_upper, _, _, state = heapq.heappop(heap)
        states += 1
        group_results = queue_results[lane]
        if len(group_results) >= preferences.max_candidates:
            threshold = sorted((r.total_lineup_score for r in group_results), reverse=True)[
                preferences.max_candidates - 1
            ]
            if -neg_upper < threshold:
                continue
        if not any(state.remaining):
            starters = list(state.selected)
            variants = [[]]
            if preferences.include_trading_purchases:
                extra_pool = sorted(
                    (
                        p
                        for p in players
                        if p.source != "owned"
                        and p.player_id not in {s.player_id for s in state.selected}
                    ),
                    key=lambda p: (-p.trading_score, p.player_id),
                )
                variants += [extra_pool[:n] for n in range(1, min(24, len(extra_pool)) + 1)]
            for extras in variants:
                plan = plan_trades(
                    starters,
                    owned,
                    cash,
                    preferences,
                    target,
                    now,
                    extras,
                    reserved_squad_slots,
                )
                if plan is not None:
                    candidate = Candidate(
                        candidate_id=str(next(serial)),
                        formation=state.formation,
                        resource_group=("owned" if state.source_group == "owned" else "external"),
                        starters=starters,
                        total_lineup_score=state.score,
                        tie_break=rng.random(),
                        trading_plan=plan,
                    )
                    results.append(candidate)
                    group_results.append(candidate)
            continue
        if sum(len(queue) for queue in heaps.values()) + states >= max_states:
            truncated = True
            break
        pos = next(i for i, n in enumerate(state.remaining) if n)
        bucket = state.buckets[pos]
        for index in range(state.offsets[pos], len(bucket) - state.remaining[pos] + 1):
            player = bucket[index]
            selected = state.selected + (player,)
            if not financially_possible(selected):
                continue
            new_remaining = list(state.remaining)
            new_remaining[pos] -= 1
            new_offsets = list(state.offsets)
            new_offsets[pos] = index + 1
            new_score = state.score + player.lineup_score
            upper = _upper_bound(
                state.buckets,
                tuple(new_remaining),
                tuple(new_offsets),
                selected,
                new_score,
                state.source_group,
                purchase_capacity(selected) if lane == state.source_group else None,
            )
            if upper is None or not financially_possible(
                selected, state.buckets, tuple(new_remaining), tuple(new_offsets)
            ):
                continue
            heapq.heappush(
                heap,
                (
                    -upper,
                    sum(new_remaining),
                    next(serial),
                    _SearchState(
                        state.source_group,
                        state.formation,
                        state.buckets,
                        tuple(new_remaining),
                        tuple(new_offsets),
                        selected,
                        new_score,
                    ),
                ),
            )
    results.sort(
        key=lambda r: (
            r.resource_group != "owned",
            -r.total_lineup_score,
            -r.trading_plan.projected_cash,
            -formation_specs[r.formation].midfielders,
            r.tie_break,
        )
    )
    owned_results = [r for r in results if r.resource_group == "owned"]
    external_results: list[Candidate] = []
    seen = set()
    for result in results:
        if result.resource_group != "external":
            continue
        identity = (
            result.formation,
            frozenset(p.player_id for p in result.starters),
            frozenset(p.player_id for p in result.trading_plan.trading_purchases),
        )
        if identity not in seen:
            external_results.append(result)
            seen.add(identity)
    if owned_results:
        # Acquiring starters must improve on the strongest feasible owned XI.
        baseline = owned_results[0].total_lineup_score
        external_results = [r for r in external_results if r.total_lineup_score > baseline]
    best_owned: dict[str, Candidate] = {}
    for result in owned_results:
        best_owned.setdefault(result.formation, result)
    owned_pool = [p for p in players if p.source == "owned"] or owned
    external_results = [
        r
        for r in external_results
        if _improves_replaced(r, best_owned.get(r.formation), owned_pool)
    ]
    # Reserve external comparisons without exceeding the caller's total result limit.
    external_slots = min(len(external_results), preferences.max_candidates // 2)
    owned_slots = min(len(owned_results), preferences.max_candidates - external_slots)
    budget = preferences.max_candidates - owned_slots
    # All enabled acquisition sources compete on workflow ranking, without source quotas.
    selected_results = owned_results[:owned_slots] + external_results[:budget]
    return selected_results, not any(heaps.values()) and not truncated, states
