"""HTTP client for the private scraping service."""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping
from typing import Any

import httpx
from fantasy_observability import TracedClient, http_event_hooks
from fantasy_observability.asgi import outbound_headers
from pydantic import SecretStr

from fantasy_api.domain.errors import UpstreamError

logger = logging.getLogger(__name__)

_ALLOWED_PATHS = frozenset(
    {
        "/internal/players/futbolfantasy",
        "/internal/scrape/standings",
        "/internal/radar/datamb",
        "/internal/clubs/{slug}",
        "/internal/clubs/{slug}/news",
    }
)
_CLUB_PATH = re.compile(r"^/internal/clubs/[a-z0-9]+(?:-[a-z0-9]+)*(?:/news)?$")


def _path_allowed(path: str) -> bool:
    """Allow a fixed internal path or one verified club dossier path."""
    if path in _ALLOWED_PATHS:
        return True
    return _CLUB_PATH.fullmatch(path) is not None


class ScrapingClient(TracedClient):
    """Call scraping internal routes with a service token."""

    __traced__ = ("get_json",)

    def __init__(
        self,
        *,
        base_url: str,
        service_token: SecretStr,
        timeout_seconds: float,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._token = service_token
        self._http = httpx.AsyncClient(
            event_hooks=http_event_hooks(),
            transport=transport,
            timeout=timeout_seconds,
        )

    @property
    def enabled(self) -> bool:
        """Return True when a scraping base URL is configured."""
        return bool(self._base_url)

    async def aclose(self) -> None:
        """Close the shared HTTP client."""
        await self._http.aclose()

    async def get_json(
        self, path: str, params: Mapping[str, str], *, timeout_seconds: float | None = None
    ) -> Any:
        """GET a fixed internal path and return JSON."""
        if not self.enabled:
            raise UpstreamError(
                "scraping disabled",
                status_code=503,
                category="scraping_disabled",
            )
        if not _path_allowed(path):
            raise UpstreamError("invalid scraping path", category="scraping_error")
        url = f"{self._base_url}{path}"
        headers = {
            "Accept": "application/json",
            "X-Service-Token": self._token.get_secret_value(),
            **outbound_headers(),
        }
        try:
            response = await self._http.get(
                url,
                params=params,
                headers=headers,
                timeout=(
                    timeout_seconds if timeout_seconds is not None else httpx.USE_CLIENT_DEFAULT
                ),
            )
        except httpx.TimeoutException as exc:
            logger.warning("scraping timeout on %s: %s", path, type(exc).__name__)
            raise UpstreamError(
                "scraping unavailable",
                status_code=503,
                category="scraping_unavailable",
            ) from None
        except httpx.HTTPError as exc:
            logger.warning("scraping error on %s: %s", path, type(exc).__name__)
            raise UpstreamError(
                "scraping unavailable",
                status_code=503,
                category="scraping_unavailable",
            ) from None
        if path == "/internal/radar/datamb" and not response.is_success:
            # Keep only a known code and numeric status; never expose upstream detail.
            try:
                body = response.json()
            except ValueError:
                body = None
            code = body.get("error") if isinstance(body, dict) else None
            provider_status = (
                {
                    "upstream_rate_limited": 429,
                    "upstream_blocked": 403,
                    "robots_disallowed": 403,
                }.get(code, response.status_code)
                if isinstance(code, str)
                else response.status_code
            )
            invalid = code == "unexpected_content"
            raise UpstreamError(
                "Radar source is unavailable or invalid",
                status_code=502 if invalid else 503,
                category="radar_source_invalid" if invalid else "radar_source_unavailable",
                provider_status=provider_status,
            )
        if response.status_code == 404:
            category = "stats_source_not_found"
            try:
                error_body = response.json()
            except ValueError:
                error_body = None
            if isinstance(error_body, dict) and error_body.get("error") in {
                "player_not_found",
                "player_alias_unavailable",
            }:
                # Preserve this safe category without exposing the upstream body or detail.
                category = str(error_body["error"])
            raise UpstreamError(
                "stats source not found",
                status_code=404,
                category=category,
            )
        if response.status_code == 409 and path == "/internal/players/futbolfantasy":
            raise UpstreamError(
                "player identity could not be matched to the requested club",
                status_code=409,
                category="player_ambiguous",
            )
        if response.status_code in {429, 503}:
            raise UpstreamError(
                "scraping unavailable",
                status_code=503,
                category="scraping_unavailable",
            )
        if response.status_code in {401, 403}:
            raise UpstreamError(
                "scraping misconfigured",
                status_code=502,
                category="scraping_error",
            )
        if response.status_code < 200 or response.status_code >= 300:
            raise UpstreamError(
                "scraping error",
                status_code=502,
                category="scraping_error",
            )
        try:
            return response.json()
        except ValueError as exc:
            logger.warning("scraping non-json on %s: %s", path, type(exc).__name__)
            raise UpstreamError(
                "scraping error",
                status_code=502,
                category="scraping_error",
            ) from None
