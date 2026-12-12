"""FastAPI factory for the Fantasy Builder API."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fantasy_observability import flush
from fantasy_observability.asgi import RequestContextMiddleware
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from opentelemetry import trace
from opentelemetry.trace import Status, StatusCode

from fantasy_api.api import (
    auto_market,
    buyout,
    calendar,
    clubs,
    leagues,
    lineup_builder,
    market,
    me,
    player_stats,
    players,
    premium,
    scouting,
    standings,
    teams,
)
from fantasy_api.api.deps import AppContainer, build_container, set_container
from fantasy_api.config import Settings, get_settings
from fantasy_api.domain.errors import (
    BuilderError,
    NeedsReauthError,
    NotFoundError,
    UnauthorizedError,
    UpstreamError,
)
from fantasy_api.observability import configure
from fantasy_api.openapi import API_DESCRIPTION, OPENAPI_TAGS, attach_openapi
from fantasy_api.schemas.common import ErrorResponse, HealthResponse
from fantasy_api.schemas.lineup_builder import BuildFailure

logger = logging.getLogger(__name__)


def _record_error(exc: Exception, status: int) -> None:
    """Mark the active server span with the error type; a 5xx also sets ERROR status."""
    span = trace.get_current_span()
    if not span.is_recording():
        return
    span.set_attribute("error.type", type(exc).__name__)
    if status >= 500:
        span.set_status(Status(StatusCode.ERROR, type(exc).__name__))


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    container: AppContainer | None = getattr(app.state, "container", None)
    if container is None:
        container = build_container(app.state.settings)
        app.state.container = container
    set_container(container)
    try:
        if container.settings.scouting_database_url and container.scouting_service:
            await container.scouting_service.repository.start()
        if container.auto_market_service and (
            container.settings.auto_market_database_url or container.settings.scouting_database_url
        ):
            await container.auto_market_service.repository.start()
        yield
    finally:
        await container.aclose()
        flush()


def create_app(
    settings: Settings | None = None,
    container: AppContainer | None = None,
) -> FastAPI:
    """Build the FastAPI application.

    Args:
        settings: Optional settings override.
        container: Optional pre-wired container (tests).

    Returns:
        Configured FastAPI app.
    """
    cfg = settings or get_settings()
    app = FastAPI(
        title=cfg.app_name,
        version="0.7.0",
        description=API_DESCRIPTION,
        openapi_tags=OPENAPI_TAGS,
        lifespan=_lifespan,
    )
    app.state.settings = cfg
    if container is not None:
        app.state.container = container
        set_container(container)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-Id"],
    )
    # Outermost: binds the request id and logs one access line per request.
    app.add_middleware(RequestContextMiddleware)
    configure(cfg, app=app)
    app.include_router(scouting.router)
    app.include_router(auto_market.router)
    app.include_router(me.router)
    app.include_router(leagues.router)
    app.include_router(premium.router)
    app.include_router(lineup_builder.router)
    app.include_router(teams.router)
    app.include_router(calendar.router)
    app.include_router(standings.router)
    app.include_router(clubs.router)
    app.include_router(players.router)
    app.include_router(player_stats.router)
    app.include_router(market.router)
    app.include_router(buyout.router)
    attach_openapi(app)

    @app.get(
        "/health",
        response_model=HealthResponse,
        tags=["health"],
        summary="Liveness probe",
    )
    @app.get(
        "/health/live",
        response_model=HealthResponse,
        tags=["health"],
        summary="Liveness probe",
    )
    async def health_live() -> HealthResponse:
        """Return process liveness."""
        return HealthResponse(status="ok")

    @app.get(
        "/health/ready",
        response_model=HealthResponse,
        tags=["health"],
        summary="Readiness probe",
    )
    async def health_ready() -> HealthResponse:
        """Return process readiness, including configured application storage."""
        runtime = app.state.container
        if runtime.settings.scouting_database_url and runtime.scouting_service:
            await runtime.scouting_service.repository.ready()
        if runtime.auto_market_service and (
            runtime.settings.auto_market_database_url or runtime.settings.scouting_database_url
        ):
            await runtime.auto_market_service.repository.ready()
        return HealthResponse(status="ok")

    @app.exception_handler(UnauthorizedError)
    async def unauthorized_handler(
        _request: Request,
        exc: UnauthorizedError,
    ) -> JSONResponse:
        _record_error(exc, 401)
        body = ErrorResponse(error="unauthorized", detail=str(exc))
        return JSONResponse(status_code=401, content=body.model_dump(mode="json"))

    @app.exception_handler(NotFoundError)
    async def not_found_handler(
        _request: Request,
        exc: NotFoundError,
    ) -> JSONResponse:
        _record_error(exc, 404)
        body = ErrorResponse(error="not_found", detail=str(exc))
        return JSONResponse(status_code=404, content=body.model_dump(mode="json"))

    @app.exception_handler(NeedsReauthError)
    async def needs_reauth_handler(
        _request: Request,
        exc: NeedsReauthError,
    ) -> JSONResponse:
        _record_error(exc, 401)
        body = ErrorResponse(error="needs_reauth", detail=str(exc))
        return JSONResponse(status_code=401, content=body.model_dump(mode="json"))

    @app.exception_handler(UpstreamError)
    async def upstream_handler(
        _request: Request,
        exc: UpstreamError,
    ) -> JSONResponse:
        status = exc.status_code or 502
        _record_error(exc, status if 400 <= status < 600 else 502)
        if _request.url.path.startswith("/lineup-builder/"):
            reasons = (
                [d.get("code") for d in exc.diagnostics] if isinstance(exc, BuilderError) else []
            )
            logger.warning(
                "lineup_builder_failed status=%s category=%s reasons=%s",
                status,
                exc.category,
                reasons,
            )
        body = (
            BuildFailure(error=exc.category, detail=str(exc), diagnostics=exc.diagnostics)
            if isinstance(exc, BuilderError)
            else ErrorResponse(error=exc.category, detail=str(exc))
        )
        return JSONResponse(
            status_code=status if 400 <= status < 600 else 502,
            content=body.model_dump(mode="json"),
        )

    return app


def run() -> None:
    """Run the API with uvicorn."""
    import uvicorn

    uvicorn.run(
        "fantasy_api.main:create_app",
        factory=True,
        host="0.0.0.0",
        port=8001,
        reload=False,
    )


def __getattr__(name: str) -> FastAPI:
    if name == "app":
        return create_app()
    raise AttributeError(name)
