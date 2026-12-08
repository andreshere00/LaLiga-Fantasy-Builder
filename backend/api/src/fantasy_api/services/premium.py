"""Premium entitlement application service."""

from __future__ import annotations

from collections.abc import Mapping

from fantasy_api.domain.errors import NotFoundError, UpstreamError
from fantasy_api.domain.premium import PremiumEntitlements, required_lineup_modules
from fantasy_api.schemas.leagues import FantasyLeague
from fantasy_api.schemas.payload import as_object_list
from fantasy_api.services.leagues import LeaguesService
from fantasy_api.services.payload import parse_payload

PREMIUM_UNAVAILABLE = "premium_feature_unavailable"


class PremiumService:
    """Resolve premium entitlements from the caller's own league list.

    Entitlements are read fresh on every call, because a league admin can switch a module
    off at any time. Nothing is cached across callers.

    Args:
        leagues: Leagues application service used to read the caller's leagues.
    """

    def __init__(self, leagues: LeaguesService) -> None:
        self._leagues = leagues

    async def get_entitlements(self, internal_jwt: str, league_id: str) -> PremiumEntitlements:
        """Return the entitlements of one of the caller's leagues.

        Args:
            internal_jwt: Auth-issued internal access token.
            league_id: Fantasy league identifier.

        Returns:
            Effective premium entitlements for that league.

        Raises:
            NotFoundError: When the league is not in the caller's league list.
            UpstreamError: When Fantasy returns an unexpected leagues payload.
        """
        leagues = await self._list_leagues(internal_jwt)
        league = next((row for row in leagues if str(row.id) == league_id), None)
        if league is None:
            raise NotFoundError("caller league was not found")
        return PremiumEntitlements.from_league(league)

    async def require_lineup_modules(
        self,
        internal_jwt: str,
        team_id: str,
        body: Mapping[str, object],
    ) -> None:
        """Reject a lineup write that uses premium modules its league does not offer.

        Writes without premium fields return at once, without reading leagues.

        Args:
            internal_jwt: Auth-issued internal access token.
            team_id: Fantasy team identifier the lineup belongs to.
            body: Lineup write payload with snake_case keys.

        Raises:
            UpstreamError: 422 ``premium_feature_unavailable`` when the team's league cannot
                be resolved or a required module is off; 502 on an unexpected leagues payload.
        """
        if not required_lineup_modules(body):
            return
        leagues = await self._list_leagues(internal_jwt)
        league = next(
            (row for row in leagues if row.team and str(row.team.id) == team_id),
            None,
        )
        if league is None:
            raise UpstreamError(
                "premium lineup fields need a team in one of your leagues",
                status_code=422,
                category=PREMIUM_UNAVAILABLE,
            )
        missing = PremiumEntitlements.from_league(league).missing_for_lineup(body)
        if missing:
            names = ", ".join(module.value for module in missing)
            raise UpstreamError(
                f"premium module not available in this league: {names}",
                status_code=422,
                category=PREMIUM_UNAVAILABLE,
            )

    async def _list_leagues(self, internal_jwt: str) -> list[FantasyLeague]:
        """Read and validate the caller's leagues; a row without ``id`` is a shape error."""
        raw = await self._leagues.list_leagues(internal_jwt)
        rows = parse_payload(as_object_list, raw)
        if any("id" not in row for row in rows):
            raise UpstreamError(
                "fantasy payload had an unexpected shape",
                status_code=502,
                category="fantasy_error",
            )
        return [parse_payload(FantasyLeague.model_validate, row) for row in rows]
