"""Premium entitlements HTTP controller."""

from __future__ import annotations

from dataclasses import asdict

from fantasy_observability.asgi import TracedAPIRouter
from fastapi import Header, Path

from fantasy_api.api.deps import get_container, get_current_user
from fantasy_api.domain.premium import PremiumEntitlements, PremiumModule
from fantasy_api.openapi import PREMIUM_ERROR_RESPONSES
from fantasy_api.schemas.premium import (
    PremiumEntitlementsResponse,
    PremiumIdealTerms,
    PremiumLoanTerms,
    PremiumModuleFlags,
)

router = TracedAPIRouter(tags=["premium"])


@router.get(
    "/leagues/{league_id}/premium",
    response_model=PremiumEntitlementsResponse,
    responses=PREMIUM_ERROR_RESPONSES,
    summary="Get premium entitlements for a league",
)
async def get_premium(
    league_id: str = Path(description="Fantasy league identifier."),
    authorization: str | None = Header(
        default=None,
        description="Bearer internal JWT issued by identity ``GET /auth/token``.",
    ),
) -> PremiumEntitlementsResponse:
    """Return which premium modules the caller may use in a league.

    Read fresh from Fantasy on every call, failing closed: a module is available only when
    the league is Premium and its flag is ``True``.

    Args:
        league_id: Fantasy league identifier from ``GET /leagues``.
        authorization: ``Bearer <internal JWT>``.

    Returns:
        Module availability, allowed formations and premium parameters.
    """
    _user, internal_jwt = await get_current_user(authorization)
    entitlements = await get_container().premium_service.get_entitlements(
        internal_jwt,
        league_id,
    )
    return _to_response(league_id, entitlements)


def _to_response(league_id: str, entitlements: PremiumEntitlements) -> PremiumEntitlementsResponse:
    """Map domain entitlements to the public response."""
    flags = {module.value: entitlements.has(module) for module in PremiumModule}
    return PremiumEntitlementsResponse(
        league_id=league_id,
        premium=entitlements.is_premium,
        modules=PremiumModuleFlags(**flags),
        formations=list(entitlements.formations()),
        loan=PremiumLoanTerms(**asdict(entitlements.loan)) if entitlements.loan else None,
        ideal=(
            PremiumIdealTerms(reward=entitlements.ideal_reward)
            if entitlements.has(PremiumModule.IDEAL)
            else None
        ),
    )
