"""Premium entitlement response schemas for OpenAPI / Swagger."""

from __future__ import annotations

from fantasy_api.schemas.common import FlexibleModel


class PremiumModuleFlags(FlexibleModel):
    """Whether each premium module is available; ``False`` also covers unknown upstream."""

    formations: bool
    captain: bool
    bench: bool
    coach: bool
    loan: bool
    ideal: bool


class PremiumLoanTerms(FlexibleModel):
    """Loan settings as Fantasy reports them; ``None`` means upstream omitted the value."""

    duration: int | None = None
    max_loans: int | None = None
    min_percentage: float | None = None
    enable_conclude: bool | None = None


class PremiumIdealTerms(FlexibleModel):
    """Ideal XI settings as Fantasy reports them."""

    reward: int | None = None


class PremiumEntitlementsResponse(FlexibleModel):
    """Effective premium entitlements for one of the caller's leagues.

    A module is available only when the league is Premium and its flag is ``True``.
    ``loan`` and ``ideal`` are objects exactly when their module is available, with ``None``
    for each setting upstream omits.
    """

    league_id: str
    premium: bool
    modules: PremiumModuleFlags
    formations: list[str]
    loan: PremiumLoanTerms | None = None
    ideal: PremiumIdealTerms | None = None
