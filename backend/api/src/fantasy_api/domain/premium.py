"""Premium league entitlements resolved from verified Fantasy league reads.

Fantasy enforces Premium rules. This module only decides, failing closed, whether the API
may offer or forward a premium module for one league.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum

from fantasy_api.schemas.leagues import FantasyLeague, LoanPremiumConfig
from fantasy_api.schemas.lineup_builder import FREE_FORMATIONS, PREMIUM_FORMATIONS


class PremiumModule(StrEnum):
    """Premium modules a league admin can switch on, named as Fantasy flags them."""

    FORMATIONS = "formations"
    CAPTAIN = "captain"
    BENCH = "bench"
    COACH = "coach"
    LOAN = "loan"
    IDEAL = "ideal"


LINEUP_PREMIUM_FIELDS: Mapping[str, PremiumModule] = {
    "captain": PremiumModule.CAPTAIN,
    "bench": PremiumModule.BENCH,
    "coach": PremiumModule.COACH,
}


_EMPTY_VALUES: tuple[object, ...] = (None, "", {})


@dataclass(frozen=True, slots=True)
class LoanTerms:
    """Loan parameters as Fantasy reports them; ``None`` means upstream omitted the value.

    Attributes:
        duration: Loan duration as reported upstream (unit unverified).
        max_loans: Maximum loans per matchday.
        min_percentage: Loan fee as a share of market value, as reported upstream.
        enable_conclude: Whether a loan can be concluded early.
    """

    duration: int | None
    max_loans: int | None
    min_percentage: float | None
    enable_conclude: bool | None


@dataclass(frozen=True, slots=True)
class PremiumEntitlements:
    """Effective premium modules and parameters for one league.

    Attributes:
        is_premium: Whether Fantasy reports the league as Premium.
        modules: Modules that are both Premium-backed and switched on.
        loan: Loan terms, only when the loan module is available.
        ideal_reward: Ideal XI reward, only when the ideal module is available.
    """

    is_premium: bool
    modules: frozenset[PremiumModule]
    loan: LoanTerms | None = None
    ideal_reward: int | None = None

    @classmethod
    def from_league(cls, league: FantasyLeague) -> PremiumEntitlements:
        """Resolve entitlements, treating every missing or non-``True`` flag as off.

        Args:
            league: Validated Fantasy league read for the caller.

        Returns:
            Entitlements where a module is on only if ``premium`` and its flag are ``True``.
        """
        if league.premium is not True:
            return cls(is_premium=False, modules=frozenset())
        config = league.config
        flags = config.premium_features if config else None
        modules = frozenset(
            module
            for module in PremiumModule
            if flags is not None and getattr(flags, module.value, None) is True
        )
        settings = config.premium_configurations if config else None
        loan = settings.loan if settings else None
        ideal = settings.ideal if settings and PremiumModule.IDEAL in modules else None
        return cls(
            is_premium=True,
            modules=modules,
            loan=_loan_terms(loan) if PremiumModule.LOAN in modules else None,
            ideal_reward=ideal.reward if ideal else None,
        )

    def has(self, module: PremiumModule) -> bool:
        """Return whether the module is available in this league.

        Args:
            module: Premium module to check.

        Returns:
            ``True`` only when the league is Premium and the module is switched on.
        """
        return module in self.modules

    def formations(self) -> tuple[str, ...]:
        """Return the formation codes the league may field.

        Returns:
            Free formations, plus premium formations when that module is available.
        """
        if self.has(PremiumModule.FORMATIONS):
            return FREE_FORMATIONS + PREMIUM_FORMATIONS
        return FREE_FORMATIONS

    def missing_for_lineup(self, body: Mapping[str, object]) -> list[PremiumModule]:
        """List premium modules a lineup write needs but this league does not offer.

        Args:
            body: Lineup write payload with snake_case keys.

        Returns:
            Unavailable modules in a stable order; empty when the write is allowed.
        """
        return [module for module in required_lineup_modules(body) if not self.has(module)]


def required_lineup_modules(body: Mapping[str, object]) -> list[PremiumModule]:
    """Return the premium modules a lineup write uses, in a stable order.

    A premium field counts unless it is ``None``, ``""`` or ``{}``. A tactical formation
    counts when its ``D,M,F`` code is a premium formation.

    Args:
        body: Lineup write payload with snake_case keys.

    Returns:
        Required modules, without duplicates.
    """
    required = [
        module
        for field, module in LINEUP_PREMIUM_FIELDS.items()
        if body.get(field) not in _EMPTY_VALUES
    ]
    if _formation_code(body.get("tactical_formation")) in PREMIUM_FORMATIONS:
        required.append(PremiumModule.FORMATIONS)
    return required


def _formation_code(value: object) -> str | None:
    """Return the ``D,M,F`` code of a tactical formation list, if it is one."""
    if not isinstance(value, list) or not all(isinstance(part, int) for part in value):
        return None
    return ",".join(str(part) for part in value)


def _loan_terms(config: LoanPremiumConfig | None) -> LoanTerms:
    """Copy upstream loan settings into immutable terms; all ``None`` when omitted."""
    if config is None:
        return LoanTerms(duration=None, max_loans=None, min_percentage=None, enable_conclude=None)
    return LoanTerms(
        duration=config.duration,
        max_loans=config.max_loans,
        min_percentage=config.min_percentage,
        enable_conclude=config.enable_conclude,
    )
