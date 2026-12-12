"""Services, solver and radar: exactly the listed use cases are traced."""

from __future__ import annotations

from typing import Any

import pytest
from fantasy_api.domain.lineup_builder import planning, search
from fantasy_api.radar import eligibility, releases
from fantasy_api.services import radar_sync
from fantasy_api.services.auto_market import AutoMarketService
from fantasy_api.services.auto_market_executor import AutoMarketExecutor
from fantasy_api.services.buyout import BuyoutService
from fantasy_api.services.clubs import ClubsService
from fantasy_api.services.lineup_builder import LineupBuilderService
from fantasy_api.services.market import MarketService
from fantasy_api.services.player_radar import PlayerRadarService
from fantasy_api.services.player_stats import PlayerStatsService
from fantasy_api.services.premium import PremiumService
from fantasy_api.services.scouting import ScoutingService
from fantasy_api.services.teams import TeamsService
from fantasy_observability import traced_methods
from fantasy_observability.tracing import is_traced

# ---- Mocks, fixtures & helpers ---- #

EXPECTED_METHODS = {
    AutoMarketService: {"arm", "update", "renew", "cancel", "delete_account"},
    AutoMarketExecutor: {"evaluate", "_write"},
    MarketService: {
        "create_bid",
        "update_bid",
        "cancel_bid",
        "create_listing",
        "create_immediate_sale",
        "delete_listing",
        "accept_offer",
        "reject_offer",
        "create_direct_offer",
        "cancel_offer",
    },
    BuyoutService: {"pay_buyout", "increase_buyout", "activate_shield"},
    TeamsService: {"put_lineup"},
    ScoutingService: {"watch", "refresh", "evaluate"},
    LineupBuilderService: {"build"},
    PlayerStatsService: {"detail"},
    PlayerRadarService: {"get_radar"},
    PremiumService: {"get_entitlements"},
    ClubsService: {"get_dossier"},
}
EXPECTED_FUNCTIONS = {
    search: {"search_candidates"},
    planning: {"plan_trades"},
    radar_sync: {"plan_tasks", "fetch_tasks", "compile_dataset"},
    eligibility: {"filter_publication"},
    releases: {"load_release", "publish_release", "rollback_release"},
}


def _traced_functions(module: Any) -> set[str]:
    return {
        name
        for name, value in vars(module).items()
        if callable(value)
        and getattr(value, "__module__", None) == module.__name__
        and is_traced(value)
    }


# ---- Happy path ---- #


@pytest.mark.parametrize("cls", list(EXPECTED_METHODS), ids=lambda cls: cls.__name__)
def test_traced_methods_service_matches_listed_methods(cls: type) -> None:
    # Arrange / Act
    names = traced_methods(cls)

    # Assert
    assert names == EXPECTED_METHODS[cls]


@pytest.mark.parametrize(
    "module", list(EXPECTED_FUNCTIONS), ids=lambda module: module.__name__.rsplit(".", 1)[-1]
)
def test_traced_functions_module_matches_listed_functions(module: Any) -> None:
    # Arrange / Act
    names = _traced_functions(module)

    # Assert
    assert names == EXPECTED_FUNCTIONS[module]


# ---- Edge cases ---- #


def test_plan_trades_traced_wrapper_keeps_signature() -> None:
    # Arrange
    import inspect

    # Act
    wrapped = inspect.signature(planning.plan_trades)
    original = inspect.signature(planning.plan_trades.__wrapped__)

    # Assert
    assert wrapped == original
