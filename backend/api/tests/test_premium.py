# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import pytest
from fantasy_api.domain.premium import (
    LoanTerms,
    PremiumEntitlements,
    PremiumModule,
    required_lineup_modules,
)
from fantasy_api.schemas.leagues import FantasyLeague
from fantasy_api.schemas.lineup_builder import FREE_FORMATIONS, PREMIUM_FORMATIONS

ALL_FLAGS_ON = {module.value: True for module in PremiumModule}


def _league(
    *,
    premium: object = True,
    features: object = None,
    configurations: object = None,
) -> FantasyLeague:
    config: dict[str, object] = {}
    if features is not None:
        config["premiumFeatures"] = features
    if configurations is not None:
        config["premiumConfigurations"] = configurations
    payload: dict[str, object] = {"id": "lg1", "config": config}
    if premium is not None:
        payload["premium"] = premium
    return FantasyLeague.model_validate(payload)


def _base_lineup(**extra: object) -> dict[str, object]:
    return {
        "goalkeeper": "pt-1",
        "defender": ["pt-2", "pt-3", "pt-4", "pt-5"],
        "midfield": ["pt-6", "pt-7", "pt-8"],
        "striker": ["pt-9", "pt-10", "pt-11"],
        "tactical_formation": [4, 3, 3],
        **extra,
    }


# ---- Happy path ---- #


def test_from_league_all_flags_on_enables_every_module() -> None:
    # Arrange
    league = _league(features=ALL_FLAGS_ON)

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.is_premium is True
    assert entitlements.modules == frozenset(PremiumModule)


@pytest.mark.parametrize("module", list(PremiumModule))
def test_has_single_flag_on_enables_only_that_module(module: PremiumModule) -> None:
    # Arrange
    league = _league(features={module.value: True})

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.modules == frozenset({module})
    assert entitlements.has(module) is True


def test_from_league_loan_and_ideal_on_copies_upstream_parameters() -> None:
    # Arrange
    league = _league(
        features={"loan": True, "ideal": True},
        configurations={
            "loan": {"duration": 1, "maxLoans": 3, "minPercentage": 25, "enableConclude": True},
            "ideal": {"reward": 500_000},
        },
    )

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.loan == LoanTerms(
        duration=1, max_loans=3, min_percentage=25, enable_conclude=True
    )
    assert entitlements.ideal_reward == 500_000


def test_formations_module_on_adds_premium_formations() -> None:
    # Arrange
    entitlements = PremiumEntitlements.from_league(_league(features={"formations": True}))

    # Act
    formations = entitlements.formations()

    # Assert
    assert formations == FREE_FORMATIONS + PREMIUM_FORMATIONS


@pytest.mark.parametrize(
    ("extra", "expected"),
    [
        ({}, []),
        ({"captain": "pt-9"}, [PremiumModule.CAPTAIN]),
        ({"bench": {"goalkeeper": "pt-12"}}, [PremiumModule.BENCH]),
        ({"coach": "pt-20"}, [PremiumModule.COACH]),
        ({"tactical_formation": [3, 6, 1]}, [PremiumModule.FORMATIONS]),
        (
            {"captain": "pt-9", "coach": "pt-20", "tactical_formation": [5, 2, 3]},
            [PremiumModule.CAPTAIN, PremiumModule.COACH, PremiumModule.FORMATIONS],
        ),
    ],
)
def test_required_lineup_modules_premium_fields_lists_their_modules(
    extra: dict[str, object],
    expected: list[PremiumModule],
) -> None:
    # Arrange
    body = _base_lineup(**extra)

    # Act
    required = required_lineup_modules(body)

    # Assert
    assert required == expected


def test_missing_for_lineup_entitled_league_returns_nothing() -> None:
    # Arrange
    entitlements = PremiumEntitlements.from_league(_league(features=ALL_FLAGS_ON))
    body = _base_lineup(captain="pt-9", tactical_formation=[4, 6, 0])

    # Act
    missing = entitlements.missing_for_lineup(body)

    # Assert
    assert missing == []


# ---- Error paths ---- #


@pytest.mark.parametrize("premium", [False, None])
def test_from_league_not_premium_disables_every_module(premium: object) -> None:
    # Arrange
    league = _league(premium=premium, features=ALL_FLAGS_ON)

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.is_premium is False
    assert entitlements.modules == frozenset()
    assert entitlements.formations() == FREE_FORMATIONS


@pytest.mark.parametrize("value", [False, None])
def test_has_flag_off_or_null_keeps_module_off(value: object) -> None:
    # Arrange
    league = _league(features={"captain": value})

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.has(PremiumModule.CAPTAIN) is False


def test_missing_for_lineup_standard_league_lists_every_used_module() -> None:
    # Arrange
    entitlements = PremiumEntitlements.from_league(_league(premium=False))
    body = _base_lineup(captain="pt-9", bench={"goalkeeper": "pt-12"})

    # Act
    missing = entitlements.missing_for_lineup(body)

    # Assert
    assert missing == [PremiumModule.CAPTAIN, PremiumModule.BENCH]


# ---- Edge cases ---- #


@pytest.mark.parametrize("value", [1, "1", "true", "yes", "on"])
def test_from_league_truthy_non_boolean_flags_enable_nothing(value: object) -> None:
    # Arrange
    league_flag = _league(premium=value, features=ALL_FLAGS_ON)
    module_flag = _league(features={"captain": value})

    # Act
    from_league_flag = PremiumEntitlements.from_league(league_flag)
    from_module_flag = PremiumEntitlements.from_league(module_flag)

    # Assert
    assert from_league_flag.is_premium is False
    assert from_module_flag.has(PremiumModule.CAPTAIN) is False


def test_from_league_premium_without_config_enables_nothing() -> None:
    # Arrange
    league = FantasyLeague.model_validate({"id": "lg1", "premium": True})

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.is_premium is True
    assert entitlements.modules == frozenset()
    assert entitlements.loan is None
    assert entitlements.ideal_reward is None


def test_from_league_loan_on_without_config_returns_empty_terms() -> None:
    # Arrange
    league = _league(features={"loan": True})

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.loan == LoanTerms(
        duration=None, max_loans=None, min_percentage=None, enable_conclude=None
    )


def test_from_league_loan_config_with_module_off_hides_parameters() -> None:
    # Arrange
    league = _league(
        features={"loan": False, "ideal": False},
        configurations={"loan": {"maxLoans": 3}, "ideal": {"reward": 500_000}},
    )

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.loan is None
    assert entitlements.ideal_reward is None


def test_from_league_unknown_upstream_flag_is_ignored() -> None:
    # Arrange
    league = _league(features={"futureModule": True, "captain": True})

    # Act
    entitlements = PremiumEntitlements.from_league(league)

    # Assert
    assert entitlements.modules == frozenset({PremiumModule.CAPTAIN})


@pytest.mark.parametrize("value", [None, "4,3,3", [4, 3], ["3", "6", "1"]])
def test_required_lineup_modules_non_premium_formation_shapes_need_nothing(
    value: object,
) -> None:
    # Arrange
    body = _base_lineup(tactical_formation=value)

    # Act
    required = required_lineup_modules(body)

    # Assert
    assert required == []


def test_required_lineup_modules_explicit_null_captain_needs_nothing() -> None:
    # Arrange
    body = _base_lineup(captain=None)

    # Act
    required = required_lineup_modules(body)

    # Assert
    assert required == []


@pytest.mark.parametrize("extra", [{"bench": {}}, {"captain": ""}, {"coach": ""}])
def test_required_lineup_modules_empty_premium_field_needs_nothing(
    extra: dict[str, object],
) -> None:
    # Arrange
    body = _base_lineup(**extra)

    # Act
    required = required_lineup_modules(body)

    # Assert
    assert required == []
