"""Dependency injection for the Fantasy Builder API."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated, Any, Protocol

import httpx
from fastapi import Header

from fantasy_api.clients.auth_credentials import AuthCredentialsClient
from fantasy_api.clients.football import FootballClient
from fantasy_api.clients.laliga_fantasy import LaligaFantasyClient
from fantasy_api.clients.openweather import OpenWeatherClient
from fantasy_api.clients.scouting_auth import ScoutingAuthClient
from fantasy_api.clients.scraping import ScrapingClient
from fantasy_api.config import Settings, get_settings
from fantasy_api.domain.club_pages import load_futbolfantasy_club_pages
from fantasy_api.domain.errors import UnauthorizedError
from fantasy_api.domain.users import AppUser, extract_app_user_from_claims
from fantasy_api.domain.venues import VenueDirectory
from fantasy_api.repositories.auto_market import AutoMarketRepository
from fantasy_api.repositories.auto_market_sources import AutoMarketSources
from fantasy_api.repositories.auto_market_writer import AutoMarketWriter
from fantasy_api.repositories.buyout import BuyoutRepository
from fantasy_api.repositories.calendar import CalendarRepository
from fantasy_api.repositories.clubs import ClubsRepository
from fantasy_api.repositories.fixture_standings import FixtureStandingsRepository
from fantasy_api.repositories.leagues import LeaguesRepository
from fantasy_api.repositories.lineup_builder import LineupBuilderRepository
from fantasy_api.repositories.market import MarketRepository
from fantasy_api.repositories.player_radar import PlayerRadarRepository
from fantasy_api.repositories.player_stats import PlayerStatsRepository
from fantasy_api.repositories.players import PlayersRepository
from fantasy_api.repositories.scouting import ScoutingRepository
from fantasy_api.repositories.scouting_sources import ScoutingSources
from fantasy_api.repositories.standings import StandingsRepository
from fantasy_api.repositories.teams import TeamsRepository
from fantasy_api.repositories.weather import WeatherRepository
from fantasy_api.security.internal_jwt import InternalJwtValidator
from fantasy_api.services.auto_market import AutoMarketService
from fantasy_api.services.auto_market_executor import AutoMarketExecutor
from fantasy_api.services.buyout import BuyoutService
from fantasy_api.services.calendar import CalendarService
from fantasy_api.services.calendar_weather import CalendarWeatherService
from fantasy_api.services.clubs import ClubsService
from fantasy_api.services.fixture_standings import FixtureStandingsService
from fantasy_api.services.leagues import LeaguesService
from fantasy_api.services.lineup_builder import LineupBuilderService
from fantasy_api.services.lineup_builder_explanations import (
    DisabledExplanationProvider,
    OpenAIExplanationProvider,
)
from fantasy_api.services.market import MarketService
from fantasy_api.services.player_radar import PlayerRadarService
from fantasy_api.services.player_resolver import PlayerResolver
from fantasy_api.services.player_stats import PlayerStatsService
from fantasy_api.services.players import PlayersService
from fantasy_api.services.premium import PremiumService
from fantasy_api.services.scouting import ScoutingService
from fantasy_api.services.scraped_player import ScrapedPlayerProvider
from fantasy_api.services.standings import StandingsService
from fantasy_api.services.teams import TeamsService
from fantasy_api.services.weather import ForecastService


class TokenValidator(Protocol):
    """Validates internal JWTs."""

    def validate(self, token: str) -> Any:
        """Validate a JWT and return claims."""


@dataclass
class AppContainer:
    """Process-lifetime services.

    Attributes:
        settings: Loaded settings.
        jwt_validator: Internal JWT validator.
        credentials: Auth credentials client.
        laliga_client: LaLiga Fantasy HTTP client.
        leagues_service: Leagues application service.
        teams_service: Teams application service.
        calendar_service: Calendar application service.
        players_service: Players application service.
        market_service: Market application service.
        buyout_service: Buyout application service.
        scraping_client: Private scraping HTTP client.
        weather_client: OpenWeather HTTP client.
        player_stats_service: Player stats orchestrator.
        football_client: Read-only football data provider client.
        standings_service: Real LALIGA classification orchestrator.
        clubs_service: Real-club dossier orchestrator.
        calendar_weather_service: Optional matchday weather orchestrator.
        premium_service: Premium entitlement resolver over the caller's leagues.
    """

    settings: Settings
    jwt_validator: TokenValidator
    credentials: AuthCredentialsClient
    laliga_client: LaligaFantasyClient
    leagues_service: LeaguesService
    teams_service: TeamsService
    calendar_service: CalendarService
    players_service: PlayersService
    market_service: MarketService
    buyout_service: BuyoutService
    scraping_client: ScrapingClient
    weather_client: OpenWeatherClient
    player_stats_service: PlayerStatsService
    football_client: FootballClient
    standings_service: StandingsService | FixtureStandingsService
    clubs_service: ClubsService
    calendar_weather_service: CalendarWeatherService
    premium_service: PremiumService

    scouting_service: ScoutingService | None = None
    auto_market_service: AutoMarketService | None = None
    auto_market_executor: AutoMarketExecutor | None = None
    player_radar_service: PlayerRadarService | None = None
    lineup_builder_service: LineupBuilderService | None = None

    async def aclose(self) -> None:
        """Close process-lifetime HTTP clients."""
        if self.lineup_builder_service is not None:
            await self.lineup_builder_service.aclose()
        if self.scouting_service is not None:
            await self.scouting_service.aclose()
        if self.auto_market_service is not None:
            await self.auto_market_service.aclose()
        await self.credentials.aclose()
        await self.laliga_client.aclose()
        await self.scraping_client.aclose()
        await self.weather_client.aclose()
        await self.football_client.aclose()


_container: AppContainer | None = None


def _clubs_service(
    cfg: Settings,
    fantasy: LaligaFantasyClient,
    scraper: ScrapingClient,
    standings: StandingsService | FixtureStandingsService,
    resolver: PlayerResolver | None = None,
    scraped: ScrapedPlayerProvider | None = None,
) -> ClubsService:
    """Wire the dossier onto the fixture cache when that source is active."""
    fixtures = standings
    if not isinstance(fixtures, FixtureStandingsService):
        fixtures = FixtureStandingsService(
            FixtureStandingsRepository(fantasy, scraper, competition_id=cfg.laliga_competition_id),
            competition_id=cfg.laliga_competition_id,
            ttl_seconds=cfg.standings_ttl_seconds,
        )
    repository = ClubsRepository(
        fantasy,
        scraper,
        fixtures,
        competition_id=cfg.laliga_competition_id,
        catalog_ttl_seconds=cfg.player_catalog_ttl_seconds,
    )
    return ClubsService(
        repository,
        load_futbolfantasy_club_pages(),
        resolver=resolver,
        scraped=scraped,
    )


def build_container(
    settings: Settings | None = None,
    *,
    jwt_validator: TokenValidator | None = None,
    credentials: AuthCredentialsClient | None = None,
    laliga_client: LaligaFantasyClient | None = None,
    leagues_service: LeaguesService | None = None,
    teams_service: TeamsService | None = None,
    calendar_service: CalendarService | None = None,
    players_service: PlayersService | None = None,
    market_service: MarketService | None = None,
    buyout_service: BuyoutService | None = None,
    scraping_client: ScrapingClient | None = None,
    weather_client: OpenWeatherClient | None = None,
    player_stats_service: PlayerStatsService | None = None,
    scraping_transport: httpx.AsyncBaseTransport | None = None,
    weather_transport: httpx.AsyncBaseTransport | None = None,
    football_transport: httpx.AsyncBaseTransport | None = None,
) -> AppContainer:
    """Build the API container.

    Args:
        settings: Optional settings override.
        jwt_validator: Optional validator override (tests).
        credentials: Optional credentials client override (tests).
        laliga_client: Optional Fantasy client override (tests).
        leagues_service: Optional leagues service override (tests).
        teams_service: Optional teams service override (tests).
        calendar_service: Optional calendar service override (tests).
        players_service: Optional players service override (tests).
        market_service: Optional market service override (tests).
        buyout_service: Optional buyout service override (tests).
        scraping_client: Optional scraping client override (tests).
        weather_client: Optional weather client override (tests).
        player_stats_service: Optional player stats service override (tests).
        scraping_transport: Optional scraping httpx transport (tests).
        weather_transport: Optional weather httpx transport (tests).
        football_transport: Optional football provider transport (tests).

    Returns:
        Wired container.
    """
    cfg = settings or get_settings()
    validator = jwt_validator or InternalJwtValidator(
        jwks_url=cfg.auth_jwks_url,
        issuer=cfg.internal_jwt_issuer,
        audience=cfg.internal_jwt_audience,
    )
    creds = credentials or AuthCredentialsClient(
        base_url=cfg.auth_internal_base_url,
        service_token=cfg.internal_service_token,
    )
    fantasy = laliga_client or LaligaFantasyClient(
        origin=cfg.laliga_fantasy_origin,
    )
    leagues = leagues_service or LeaguesService(
        creds,
        LeaguesRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    teams = teams_service or TeamsService(
        creds,
        TeamsRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    calendar = calendar_service or CalendarService(
        CalendarRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    players = players_service or PlayersService(
        creds,
        PlayersRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    market = market_service or MarketService(
        creds,
        MarketRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    buyout = buyout_service or BuyoutService(
        creds,
        BuyoutRepository(
            fantasy,
            competition_id=cfg.laliga_competition_id,
        ),
    )
    scraper = scraping_client or ScrapingClient(
        base_url=cfg.scraping_base_url,
        service_token=cfg.scraping_service_token,
        timeout_seconds=cfg.scraping_timeout_seconds,
        transport=scraping_transport,
    )
    weather = weather_client or OpenWeatherClient(
        api_key=cfg.openweather_api_key,
        base_url=cfg.openweather_base_url,
        timeout_seconds=cfg.openweather_timeout_seconds,
        transport=weather_transport,
    )
    venues = VenueDirectory.load()
    forecasts = ForecastService(
        WeatherRepository(weather).get_forecast,
        ttl_seconds=cfg.weather_ttl_seconds,
        clock=lambda: datetime.now(tz=UTC),
    )
    players_repo = PlayersRepository(
        fantasy,
        competition_id=cfg.laliga_competition_id,
    )
    stats_repo = PlayerStatsRepository(
        fantasy,
        scraper,
        weather,
        competition_id=cfg.laliga_competition_id,
    )
    resolver = PlayerResolver(
        players_repo,
        ttl_seconds=cfg.player_catalog_ttl_seconds,
    )
    scraped_provider = ScrapedPlayerProvider(
        stats_repo,
        ttl_seconds=cfg.scraped_player_ttl_seconds,
        max_concurrency=cfg.scraping_max_concurrency,
    )
    stats = player_stats_service or PlayerStatsService(
        resolver=resolver,
        scraped=scraped_provider,
        stats_repo=stats_repo,
        venues=venues,
        clock=lambda: datetime.now(tz=UTC),
        settings=cfg,
        forecasts=forecasts,
    )
    football = FootballClient(
        api_key=cfg.api_football_key,
        timeout_seconds=cfg.standings_timeout_seconds,
        transport=football_transport,
    )
    standings: StandingsService | FixtureStandingsService
    if cfg.standings_source == "laliga-fixtures":
        standings = FixtureStandingsService(
            FixtureStandingsRepository(fantasy, scraper, competition_id=cfg.laliga_competition_id),
            competition_id=cfg.laliga_competition_id,
            ttl_seconds=cfg.standings_ttl_seconds,
        )
    else:
        standings = StandingsService(
            StandingsRepository(football, fantasy, league_id=cfg.standings_provider_league_id),
            competition_id=cfg.laliga_competition_id,
            ttl_seconds=cfg.standings_ttl_seconds,
            club_ids=cfg.standings_club_ids,
        )
    auto_market_repository = AutoMarketRepository(
        cfg.auto_market_database_url or cfg.scouting_database_url
    )
    auto_market_sources = AutoMarketSources(
        ScoutingSources(fantasy, cfg.laliga_competition_id), fantasy, cfg.laliga_competition_id
    )
    auto_market_grants = ScoutingAuthClient(
        cfg.auth_internal_base_url,
        cfg.internal_service_token,
        cfg.auto_market_service_token,
        scope="auto-market",
    )
    auto_market_service = AutoMarketService(
        auto_market_repository, auto_market_sources, creds, auto_market_grants
    )
    auto_market_executor = AutoMarketExecutor(
        auto_market_repository,
        auto_market_sources,
        AutoMarketWriter(fantasy, cfg.laliga_competition_id),
        auto_market_grants,
    )
    return AppContainer(
        settings=cfg,
        jwt_validator=validator,
        credentials=creds,
        laliga_client=fantasy,
        leagues_service=leagues,
        teams_service=teams,
        calendar_service=calendar,
        players_service=players,
        market_service=market,
        buyout_service=buyout,
        scraping_client=scraper,
        weather_client=weather,
        player_stats_service=stats,
        football_client=football,
        standings_service=standings,
        clubs_service=_clubs_service(cfg, fantasy, scraper, standings, resolver, scraped_provider),
        calendar_weather_service=CalendarWeatherService(
            CalendarRepository(fantasy, competition_id=cfg.laliga_competition_id),
            forecasts,
            venues,
            enabled=weather.enabled,
            clock=lambda: datetime.now(tz=UTC),
        ),
        premium_service=PremiumService(leagues),
        scouting_service=ScoutingService(
            ScoutingRepository(cfg.scouting_database_url),
            ScoutingSources(fantasy, cfg.laliga_competition_id),
            creds,
            ScoutingAuthClient(
                cfg.auth_internal_base_url, cfg.internal_service_token, cfg.scouting_service_token
            ),
        ),
        auto_market_service=auto_market_service,
        auto_market_executor=auto_market_executor,
        player_radar_service=PlayerRadarService(
            PlayerRadarRepository(
                dataset_root=cfg.radar_dataset_root,
                stale_days=cfg.radar_stale_days,
                maximum_days=cfg.radar_maximum_days,
            )
        ),
        lineup_builder_service=LineupBuilderService(
            LineupBuilderRepository(
                leagues,
                teams,
                calendar,
                market,
                stats,
                standings,
                cfg.laliga_competition_id,
                players=players,
                buyout=buyout,
            ),
            (
                OpenAIExplanationProvider(cfg)
                if cfg.lineup_explanations_enabled
                else DisabledExplanationProvider()
            ),
        ),
    )


def set_container(container: AppContainer) -> None:
    """Install the process-global container.

    Args:
        container: Container to install.
    """
    global _container
    _container = container


def get_container() -> AppContainer:
    """Return the process-global container.

    Returns:
        Application container.
    """
    global _container
    if _container is None:
        _container = build_container()
    return _container


async def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
) -> tuple[AppUser, str]:
    """Resolve the caller from an internal Bearer JWT.

    Args:
        authorization: ``Authorization`` header.

    Returns:
        Tuple of app user and raw JWT string (for credential forwarding).

    Raises:
        UnauthorizedError: When the header or JWT is invalid.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        raise UnauthorizedError("missing bearer token")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise UnauthorizedError("missing bearer token")
    claims = await asyncio.to_thread(get_container().jwt_validator.validate, token)
    try:
        user = extract_app_user_from_claims(claims)
    except ValueError as exc:
        raise UnauthorizedError(str(exc)) from exc
    return user, token
