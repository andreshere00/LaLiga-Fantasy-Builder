"""Premium entitlement application service."""

from __future__ import annotations

from collections.abc import Callable, Mapping

from fantasy_observability import TracedService

from fantasy_api.domain.errors import NotFoundError, UpstreamError
from fantasy_api.domain.premium import PremiumEntitlements, required_lineup_modules
from fantasy_api.schemas.leagues import FantasyLeague
from fantasy_api.schemas.payload import as_object_list
from fantasy_api.services.leagues import LeaguesService
from fantasy_api.services.payload import parse_payload

PREMIUM_UNAVAILABLE = "premium_feature_unavailable"


class PremiumService(TracedService):
    """Resolve premium entitlements from the caller's own league list.

    Entitlements are read fresh on every call, because a league admin can switch a module
    off at any time. Nothing is cached across callers.

    Args:
        leagues: Leagues application service used to read the caller's leagues.
    """

    __traced__ = ("get_entitlements",)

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
            UpstreamError: When the leagues payload or that league's row has an unexpected
                shape.
        """
        league = await self._find_league(
            internal_jwt,
            lambda row: _id_text(row.get("id")) == league_id,
        )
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
                be resolved or a required module is off; 502 when the leagues payload or that
                league's row has an unexpected shape.
        """
        if not required_lineup_modules(body):
            return
        league = await self._find_league(
            internal_jwt,
            lambda row: _team_id_text(row) == team_id,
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

    async def _find_league(
        self,
        internal_jwt: str,
        matches: Callable[[Mapping[str, object]], bool],
    ) -> FantasyLeague | None:
        """Return the first caller league whose raw row matches, validating only that row.

        A malformed row for another league must not block this one, so rows are matched
        on their raw ids first and only the match is validated (failing closed with 502).
        With no match, a row without ``id`` might have been the target, so that is a 502
        shape error rather than "not found".
        """
        raw = await self._leagues.list_leagues(internal_jwt)
        rows = parse_payload(as_object_list, raw)
        row = next((row for row in rows if matches(row)), None)
        if row is not None:
            return parse_payload(FantasyLeague.model_validate, row)
        if any("id" not in row for row in rows):
            raise UpstreamError(
                "fantasy payload had an unexpected shape",
                status_code=502,
                category="fantasy_error",
            )
        return None


def _id_text(value: object) -> str | None:
    """Return an upstream id as text; ``None``, booleans and containers are not ids."""
    if isinstance(value, bool) or not isinstance(value, str | int):
        return None
    return str(value)


def _team_id_text(row: Mapping[str, object]) -> str | None:
    """Return the caller's team id embedded in a raw league row, if any."""
    team = row.get("team")
    return _id_text(team.get("id")) if isinstance(team, Mapping) else None
