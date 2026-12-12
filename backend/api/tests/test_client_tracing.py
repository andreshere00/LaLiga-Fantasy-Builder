"""Outbound clients: exactly the listed methods are traced, and spans hold no secrets."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx
import pytest
from fantasy_api.clients.auth_credentials import AuthCredentialsClient
from fantasy_api.clients.football import FootballClient
from fantasy_api.clients.laliga_fantasy import LaligaFantasyClient
from fantasy_api.clients.openweather import OpenWeatherClient
from fantasy_api.clients.scouting_auth import ScoutingAuthClient
from fantasy_api.clients.scraping import ScrapingClient
from fantasy_api.domain.errors import UpstreamError
from fantasy_api.services.lineup_builder_explanations import OpenAIExplanationProvider
from fantasy_observability import traced_methods
from pydantic import SecretStr

# ---- Mocks, fixtures & helpers ---- #

BEARER = "laliga-bearer-secret-value"
JWT = "internal.jwt.secret"
SERVICE_TOKEN = "service-token-secret"

EXPECTED = {
    AuthCredentialsClient: {"get_laliga_bearer"},
    FootballClient: {"get_rows"},
    LaligaFantasyClient: {"get_json", "get_public_json", "put_json", "post_json", "delete_json"},
    OpenWeatherClient: {"forecast"},
    ScoutingAuthClient: {"create", "create_write", "revoke", "redeem"},
    ScrapingClient: {"get_json"},
    OpenAIExplanationProvider: {"explain"},
}


@pytest.fixture(autouse=True)
def _quiet_httpx(monkeypatch: pytest.MonkeyPatch) -> None:
    """Silence httpx's own request line, as ``configure_observability`` does in every service."""
    monkeypatch.setattr(logging.getLogger("httpx"), "level", logging.WARNING)


def _client_spans(span_exporter: Any) -> list[Any]:
    return [s for s in span_exporter.get_finished_spans() if s.attributes.get("layer") == "client"]


def _dump(spans: list[Any]) -> str:
    return json.dumps([{"n": s.name, "a": dict(s.attributes or {})} for s in spans])


# ---- Happy path ---- #


@pytest.mark.parametrize("cls", list(EXPECTED), ids=lambda cls: cls.__name__)
def test_traced_methods_client_matches_listed_methods(cls: type) -> None:
    # Arrange / Act
    names = traced_methods(cls)

    # Assert
    assert names == EXPECTED[cls]


async def test_get_json_with_bearer_records_template_and_no_secret(
    span_exporter: Any, pipe_logs: Any
) -> None:
    # Arrange
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"id": 1})

    client = LaligaFantasyClient(
        origin="https://fantasy.test", transport=httpx.MockTransport(handler)
    )

    # Act
    try:
        body = await client.get_json("/api/v4/leagues/123/teams/456", BEARER)
    finally:
        await client.aclose()

    # Assert
    assert body == {"id": 1}
    assert seen[0].headers["Authorization"] == f"Bearer {BEARER}"
    (span,) = _client_spans(span_exporter)
    assert span.attributes["server.address"] == "fantasy.test"
    assert span.attributes["http.request.method"] == "GET"
    assert span.attributes["url.template"] == "/api/v4/leagues/{id}/teams/{id}"
    assert span.attributes["http.response.status_code"] == 200
    assert len(pipe_logs.at("INFO")) == 1
    for text in (_dump([span]), pipe_logs.text):
        assert BEARER not in text
        assert "Authorization" not in text
        assert "123" not in text


async def test_get_laliga_bearer_span_hides_jwt_service_token_and_bearer(
    span_exporter: Any, pipe_logs: Any
) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"bearer_token": BEARER, "expires_at": 1})

    client = AuthCredentialsClient(
        base_url="http://auth.test",
        service_token=SERVICE_TOKEN,
        transport=httpx.MockTransport(handler),
    )

    # Act
    try:
        await client.get_laliga_bearer(JWT)
    finally:
        await client.aclose()

    # Assert
    (span,) = _client_spans(span_exporter)
    assert span.attributes["url.template"] == "/internal/laliga/bearer"
    for text in (_dump([span]), pipe_logs.text):
        for secret in (BEARER, JWT, SERVICE_TOKEN):
            assert secret not in text


async def test_scraping_get_json_drops_query_and_token(span_exporter: Any) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"rows": []})

    client = ScrapingClient(
        base_url="http://scraping.test",
        service_token=SecretStr(SERVICE_TOKEN),
        timeout_seconds=1,
        transport=httpx.MockTransport(handler),
    )

    # Act
    try:
        await client.get_json("/internal/scrape/standings", {"player": "hidden-slug"})
    finally:
        await client.aclose()

    # Assert
    (span,) = _client_spans(span_exporter)
    assert span.attributes["url.template"] == "/internal/scrape/standings"
    assert "hidden-slug" not in _dump([span])
    assert SERVICE_TOKEN not in _dump([span])


# ---- Error paths ---- #


async def test_get_json_upstream_error_still_maps_and_hides_body(
    span_exporter: Any, pipe_logs: Any
) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text=f"upstream detail {BEARER}")

    client = LaligaFantasyClient(
        origin="https://fantasy.test", transport=httpx.MockTransport(handler)
    )

    # Act
    try:
        with pytest.raises(UpstreamError) as caught:
            await client.get_json("/api/v4/leagues/9", BEARER)
    finally:
        await client.aclose()

    # Assert
    assert caught.value.status_code == 500
    assert caught.value.category == "fantasy_error"
    (span,) = _client_spans(span_exporter)
    assert span.attributes["error.type"] == "UpstreamError"
    assert span.attributes["http.response.status_code"] == 500
    for text in (_dump([span]), pipe_logs.text):
        assert BEARER not in text
        assert "upstream detail" not in text


# ---- Edge cases ---- #


async def test_scraping_get_json_disabled_raises_before_any_request(span_exporter: Any) -> None:
    # Arrange
    client = ScrapingClient(base_url="", service_token=SecretStr(SERVICE_TOKEN), timeout_seconds=1)

    # Act
    try:
        with pytest.raises(UpstreamError):
            await client.get_json("/internal/scrape/standings", {})
    finally:
        await client.aclose()

    # Assert
    (span,) = _client_spans(span_exporter)
    assert "server.address" not in span.attributes
    assert span.attributes["error.type"] == "UpstreamError"
