"""Scraper orchestrator. No HTTP, parsing or FastAPI imports."""

import asyncio
import json
import logging
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from importlib import resources

from fantasy_observability import TracedService

from fantasy_scraping.models.page import PageKind, ScrapedPage
from fantasy_scraping.scraper.cache import PageCache, route_key
from fantasy_scraping.scraper.downloader import PageDownloader
from fantasy_scraping.scraper.errors import (
    AmbiguousPlayerError,
    InvalidRequestError,
    ScrapingError,
    UnexpectedContentError,
)
from fantasy_scraping.scraper.http_client import ScrapingHttpClient
from fantasy_scraping.scraper.link_data import LinkedDataProvider
from fantasy_scraping.scraper.models import (
    Candidate,
    LinkedData,
    PlayerRef,
    PlayerRoute,
    ScrapeOptions,
    ScrapeOutcome,
    ScrapeOutcomeError,
)
from fantasy_scraping.scraper.name_aliases import (
    AliasValue,
    build_player_alias_records,
    index_player_alias_records,
)
from fantasy_scraping.scraper.normalise import normalise
from fantasy_scraping.scraper.probes import (
    competition_slugs,
    extract_fragments,
    matching_team_slugs,
    team_matches,
    team_slug,
    widget_id,
)
from fantasy_scraping.scraper.resolver import RouteResolver
from fantasy_scraping.scraper.settings import ScraperSettings
from fantasy_scraping.scraper.urls import check_season, check_slug, laliga_slug, player_url

LOGGER: logging.Logger = logging.getLogger(__name__)
MAX_BATCH: int = 25
# Probe every candidate returned by RouteResolver when a team must disambiguate.
TEAM_PROBES: int = 5
DEFAULT_INCLUDE: frozenset[PageKind] = frozenset({PageKind.PLAYER})


def _scrape_error(exc: ScrapingError) -> ScrapeOutcomeError:
    """Serialise a scraper failure for batch outcomes."""
    return ScrapeOutcomeError(
        error=exc.category,
        detail=exc.message,
        candidates=exc.candidates if isinstance(exc, AmbiguousPlayerError) else None,
    )


def load_aliases() -> dict[str, AliasValue]:
    """Build the validated route index from the reviewed identity inventory."""
    text = (
        resources.files("fantasy_scraping.scraper").joinpath("data/player_names.json").read_text()
    )
    inventory = json.loads(text)
    players = inventory.get("players") if isinstance(inventory, dict) else None
    if not isinstance(players, list) or not all(isinstance(player, dict) for player in players):
        raise ValueError("invalid player identity inventory")
    records = build_player_alias_records(players)
    return index_player_alias_records(records)


def current_season(now: datetime | None = None) -> str:
    """Return the season key containing ``now`` (seasons start in July)."""
    now = now or datetime.now(UTC)
    start = now.year if now.month >= 7 else now.year - 1
    return f"{start}-{(start + 1) % 100:02d}"


class ScraperService(TracedService):
    """Resolves players to routes and downloads their pages."""

    __traced__ = (
        "get_linked_data",
        "resolve_player_route",
        "download_player_page",
        "scrape_competition_pages",
        "scrape_player",
        "scrape_players",
        "download_club",
        "download_club_news",
        "probe",
    )

    def __init__(
        self,
        client: ScrapingHttpClient,
        cache: PageCache,
        settings: ScraperSettings,
        aliases: Mapping[str, AliasValue] | None = None,
    ) -> None:
        """Compose the repositories.

        Args:
            client: Guarded HTTP client.
            cache: Page cache.
            settings: Scraper settings.
            aliases: Optional alias table. Defaults to the committed file.
        """
        self._client: ScrapingHttpClient = client
        self._cache: PageCache = cache
        self._settings: ScraperSettings = settings
        self._links: LinkedDataProvider = LinkedDataProvider(client, cache, settings)
        self._pages: PageDownloader = PageDownloader(client, cache, settings)
        self._aliases: Mapping[str, AliasValue] = aliases if aliases is not None else load_aliases()
        self._resolver: tuple[datetime, RouteResolver] | None = None

    async def get_linked_data(self, *, refresh: bool = False) -> LinkedData:
        """Return the sitemap index.

        Args:
            refresh: Force a rebuild.

        Raises:
            LinkDataUnavailableError: No fresh or stale index exists.
        """
        return await self._links.get(refresh=refresh)

    async def resolve_player_route(
        self,
        player_name: str,
        team: str | None = None,
        *,
        season: str | None = None,
        player_id: str | None = None,
        full_name: str | None = None,
    ) -> PlayerRoute:
        """Resolve a nickname (and optional team) to one player page.

        Args:
            player_name: Catalog nickname.
            team: Free-text team name used only to settle ambiguity.
            season: Season key. Defaults to the current season.
            player_id: Master player id for the alias table. Never ``playerTeamId``.
            full_name: Optional secondary name.

        Returns:
            The resolved route.

        Raises:
            PlayerNotFoundError: No slug is close enough.
            AmbiguousPlayerError: Several players match and the team cannot settle it.
            InvalidRequestError: Bad name or season.
            ScrapingError: Index or team-probe download failed.
        """
        season = check_season(season or current_season())
        team_norm = normalise(team) if team else None
        full_norm = normalise(full_name) if full_name else None
        who = player_id if player_id else normalise(player_name)
        key = route_key(
            season,
            who,
            team_norm,
            full_name=full_norm if not player_id else None,
        )
        if hit := self._cache.get(key):
            return hit.value
        data = await self._links.get()
        if self._resolver is None or self._resolver[0] != data.fetched_at:
            self._resolver = (data.fetched_at, RouteResolver(data.player_slugs, self._aliases))
        resolution = await asyncio.to_thread(
            self._resolver[1].resolve, player_name, full_name=full_name, player_id=player_id
        )
        winner = resolution.candidates[0]
        verified = None
        slugs = [c.slug for c in resolution.candidates]
        needs_team_check = resolution.ambiguous or (winner.metric == "alias" and team_norm)
        if needs_team_check:
            if not team_norm:
                raise AmbiguousPlayerError(slugs)
            if len(resolution.candidates) > TEAM_PROBES:
                raise AmbiguousPlayerError(slugs)
            if len(matching_team_slugs(team_norm, data.team_slugs)) != 1:
                raise AmbiguousPlayerError(slugs)
            pool = resolution.candidates if resolution.ambiguous else [winner]
            winner = await self._verify_team(pool[:TEAM_PROBES], team_norm, season, data.team_slugs)
            verified = True
            if winner is None:
                raise AmbiguousPlayerError(slugs)
        route = PlayerRoute(
            slug=winner.slug,
            url=player_url(winner.slug, laliga_slug(season)),
            distance=winner.distance,
            candidates=resolution.candidates,
            metric=winner.metric,
            team_verified=verified,
        )
        self._cache.set(key, route, self._settings.ttl_route_s)
        return route

    async def download_player_page(
        self,
        route: PlayerRoute,
        season: str,
        *,
        kind: PageKind = PageKind.PLAYER,
        target: str | None = None,
        options: ScrapeOptions | None = None,
    ) -> ScrapedPage:
        """Download one page for a resolved route.

        Args:
            route: Resolved route.
            season: Season key.
            kind: Page family.
            target: Competition season slug, or the numeric widget id for the market widget.
            options: Per-request options.

        Raises:
            InvalidRequestError: A competition or widget target is missing.
            ScrapingError: Any download failure.
        """
        if kind is not PageKind.PLAYER and not target:
            raise InvalidRequestError("target required")
        return await self._pages.download(
            kind,
            player_slug=route.slug,
            season=season,
            season_slug=target if kind is PageKind.COMPETITION else laliga_slug(season),
            widget_id=target if kind is PageKind.MARKET_WIDGET else None,
            options=options,
        )

    async def scrape_competition_pages(
        self, route: PlayerRoute, season: str, *, options: ScrapeOptions | None = None
    ) -> list[ScrapedPage]:
        """Download the club-competition pages listed on the current-season profile.

        Args:
            route: Resolved route.
            season: Season key.
            options: Per-request options.

        Returns:
            One page per competition. A 404 is skipped with a warning.
        """
        profile = await self.download_player_page(route, season, options=options)
        label = f"{season[:4]}/{season[5:]}"
        pages: list[ScrapedPage] = []
        for slug in competition_slugs(profile.html, label):
            try:
                pages.append(
                    await self.download_player_page(
                        route, season, kind=PageKind.COMPETITION, target=slug, options=options
                    )
                )
            except ScrapingError as exc:
                LOGGER.warning(
                    "competition_page_unavailable slug=%s player=%s category=%s status=%s",
                    slug,
                    route.slug,
                    exc.category,
                    exc.status_code,
                )
        return pages

    async def scrape_player(
        self,
        player_name: str,
        season: str | None = None,
        *,
        team: str | None = None,
        player_id: str | None = None,
        full_name: str | None = None,
        include: frozenset[PageKind] = DEFAULT_INCLUDE,
        options: ScrapeOptions | None = None,
    ) -> list[ScrapedPage]:
        """Resolve a player and download the requested page kinds.

        Args:
            player_name: Catalog nickname.
            season: Season key. Defaults to the current season.
            team: Free-text team name.
            player_id: Master player id.
            full_name: Optional secondary name.
            include: Page kinds to return: player, market, club, then competitions.
            options: Per-request options.

        Returns:
            The requested pages.

        Raises:
            ScrapingError: Resolution or download failed.
            UnexpectedContentError: The market widget id is missing from the profile.
        """
        season = check_season(season or current_season())
        route = await self.resolve_player_route(
            player_name, team, season=season, player_id=player_id, full_name=full_name
        )
        return await self._pages_for(route, season, include, options)

    async def scrape_players(
        self,
        refs: Sequence[PlayerRef],
        season: str | None = None,
        *,
        include: frozenset[PageKind] = DEFAULT_INCLUDE,
        options: ScrapeOptions | None = None,
    ) -> list[ScrapeOutcome]:
        """Scrape a batch; one failing player never cancels the others.

        Args:
            refs: At most 25 player references.
            season: Season key.
            include: Page kinds to return.
            options: Per-request options.

        Returns:
            One outcome per reference, in order.

        Raises:
            InvalidRequestError: The batch is larger than 25.
        """
        if len(refs) > MAX_BATCH:
            raise InvalidRequestError("batch too large")
        season = check_season(season or current_season())

        async def one(ref: PlayerRef) -> ScrapeOutcome:
            try:
                route = await self.resolve_player_route(
                    ref.name,
                    ref.team,
                    season=season,
                    player_id=ref.player_id,
                    full_name=ref.full_name,
                )
                pages = await self._pages_for(route, season, include, options)
            except ScrapingError as exc:
                return ScrapeOutcome(ref=ref, error=_scrape_error(exc))
            return ScrapeOutcome(ref=ref, pages=pages, route=route)

        async with asyncio.TaskGroup() as group:
            tasks = [group.create_task(one(ref)) for ref in refs]
        return [task.result() for task in tasks]

    def invalidate(self, *, slug: str | None = None) -> int:
        """Drop cached entries, optionally only those whose key mentions ``slug``.

        Args:
            slug: Player slug, or None for everything.

        Returns:
            Number of deleted keys.
        """
        suffix = f":{slug}"
        return self._cache.delete_matching(lambda key: slug is None or key.endswith(suffix))

    async def _pages_for(
        self,
        route: PlayerRoute,
        season: str,
        include: frozenset[PageKind],
        options: ScrapeOptions | None,
    ) -> list[ScrapedPage]:
        """Download every requested kind for a route."""
        profile = await self.download_player_page(route, season, options=options)
        pages = [profile] if PageKind.PLAYER in include else []
        if PageKind.MARKET_WIDGET in include:
            if not (wid := widget_id(profile.html)):
                raise UnexpectedContentError()
            pages.append(
                await self.download_player_page(
                    route, season, kind=PageKind.MARKET_WIDGET, target=wid, options=options
                )
            )
        if PageKind.CLUB in include and (team := team_slug(profile.html)):
            pages.append(await self._club_page(season, team, options))
        elif PageKind.CLUB in include:
            LOGGER.warning("club_link_missing player=%s", route.slug)
        if PageKind.COMPETITION in include:
            pages.extend(await self.scrape_competition_pages(route, season, options=options))
        return pages

    async def _verify_team(
        self,
        candidates: list[Candidate],
        team_norm: str,
        season: str,
        team_slugs: tuple[str, ...],
    ) -> Candidate | None:
        """Return a unique candidate whose profile club matches the requested team."""
        if len(matching_team_slugs(team_norm, team_slugs)) != 1:
            return None
        matches: list[Candidate] = []
        for candidate in candidates:
            route = PlayerRoute(
                slug=candidate.slug, url="", distance=candidate.distance, metric=candidate.metric
            )
            page = await self.download_player_page(route, season)
            probed = team_slug(page.html)
            if probed is None:
                raise UnexpectedContentError()
            if team_matches(team_norm, probed, team_slugs):
                matches.append(candidate)
        if len(matches) > 1:
            raise AmbiguousPlayerError([candidate.slug for candidate in matches])
        return matches[0] if matches else None

    async def download_club(
        self, slug: str, *, season: str | None = None, options: ScrapeOptions | None = None
    ) -> ScrapedPage:
        """Download one club page.

        Args:
            slug: FutbolFantasy club slug.
            season: Season key stored on the page. Defaults to the current season.
            options: Per-request options.

        Returns:
            The cached or freshly downloaded club page.
        """
        return await self._club_page(season or current_season(), check_slug(slug), options)

    async def download_club_news(
        self, slug: str, *, season: str | None = None, options: ScrapeOptions | None = None
    ) -> ScrapedPage:
        """Download one club changelog.

        Args:
            slug: FutbolFantasy club slug.
            season: Season key stored on the page. Defaults to the current season.
            options: Per-request options.

        Returns:
            The cached or freshly downloaded ``ultimos-cambios`` page.
        """
        return await self._pages.download(
            PageKind.CLUB_NEWS,
            player_slug=check_slug(slug),
            season=season or current_season(),
            season_slug="",
            options=options,
        )

    async def _club_page(
        self, season: str, team: str, options: ScrapeOptions | None
    ) -> ScrapedPage:
        """Download the shared club calendar page."""
        return await self._pages.download(
            PageKind.CLUB, player_slug=team, season=season, season_slug="", options=options
        )

    async def probe(
        self,
        player_name: str,
        rules: dict[str, str],
        *,
        team: str | None = None,
        season: str | None = None,
        multiple: bool = True,
    ) -> dict[str, list[str]]:
        """Run CSS rules on a player profile. Developer tool; never used by the pipeline.

        Args:
            player_name: Catalog nickname.
            rules: Name to CSS selector.
            team: Free-text team name.
            season: Season key.
            multiple: Keep every match or only the first.

        Returns:
            Outer HTML fragments per rule.

        Raises:
            InvalidRequestError: Bad selector or season.
            UnexpectedContentError: A selector matched nothing.
            ScrapingError: Resolution or download failed.
        """
        season = check_season(season or current_season())
        route = await self.resolve_player_route(player_name, team, season=season)
        page = await self.download_player_page(route, season)
        return extract_fragments(page.html, rules, multiple=multiple)

    def health(self) -> dict[str, object]:
        """Report breaker, index and cache state without any network call."""
        data = self._links.peek()
        age = (datetime.now(UTC) - data.fetched_at).total_seconds() if data else None
        return {
            "breaker": self._client.breaker_state,
            "index": "loaded" if data else "missing",
            "index_players": len(data.player_slugs) if data else 0,
            "index_age_s": age,
            "cache": self._cache.stats(),
        }
