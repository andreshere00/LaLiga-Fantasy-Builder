# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import json
import logging
from typing import Any

import httpx
import pytest
from fantasy_observability import LogFormat, current_state
from fastapi.testclient import TestClient
from test_standings import Clock, html, page_data

from fantasy_scraping.config import Settings
from fantasy_scraping.main import create_app
from fantasy_scraping.observability import configure_cli, observability_settings
from fantasy_scraping.scraper.http_client import ScrapingHttpClient, _request_attributes
from fantasy_scraping.scraper.settings import ScraperSettings
from fantasy_scraping.services.standings import (
    ROBOTS_URL,
    STANDINGS_URL,
    OfficialStandingsScraper,
    allowed_standings_url,
)

SERVICE_TOKEN = "scraping-private-token"
TRACE_ID = "0af7651916cd43dd8448eb211c80319c"
TRACEPARENT = f"00-{TRACE_ID}-b7ad6b7169203331-01"


def _site(request: httpx.Request) -> httpx.Response:
    if str(request.url) == ROBOTS_URL:
        return httpx.Response(200, text="User-agent: *\nAllow: /\n")
    return httpx.Response(200, text=html(page_data()), headers={"content-type": "text/html"})


def _http_client(handler: Any = _site) -> ScrapingHttpClient:
    return ScrapingHttpClient(
        ScraperSettings(_env_file=None, contact="https://example.test", jitter_ms=(0, 0)),
        transport=httpx.MockTransport(handler),
        clock=Clock(),
        url_guard=allowed_standings_url,
        robots_url=ROBOTS_URL,
    )


def _app(scraper: OfficialStandingsScraper) -> TestClient:
    settings = Settings(_env_file=None, scraping_service_token=SERVICE_TOKEN)
    return TestClient(create_app(settings, standings_service=scraper))


def _span_text(spans: Any) -> str:
    return json.dumps(
        [{"name": span.name, "attributes": dict(span.attributes or {})} for span in spans]
    )


# ---- Happy path ---- #


def test_scrape_request_spans_share_the_caller_trace(pipe_logs: Any, span_exporter: Any) -> None:
    # Arrange
    client = _http_client()
    scraper = OfficialStandingsScraper(client)

    with _app(scraper) as app:
        # Act
        response = app.get(
            "/internal/scrape/standings",
            headers={
                "X-Service-Token": SERVICE_TOKEN,
                "X-Request-Id": "req-scrape-1",
                "traceparent": TRACEPARENT,
            },
        )

    # Assert
    assert response.status_code == 200
    assert response.headers["X-Request-Id"] == "req-scrape-1"
    spans = span_exporter.get_finished_spans()
    layers = {span.attributes.get("layer") for span in spans}
    assert {"route", "service", "client"} <= layers
    assert {format(span.context.trace_id, "032x") for span in spans} == {TRACE_ID}
    (client_span,) = [span for span in spans if span.attributes.get("layer") == "client"]
    assert client_span.attributes["server.address"] == "www.laliga.com"
    assert client_span.attributes["http.request.method"] == "GET"
    assert client_span.attributes["http.response.status_code"] == 200
    info = pipe_logs.at("INFO")
    assert any("GET /internal/scrape/standings 200" in line for line in info)
    assert len(info) <= 10
    for text in (pipe_logs.text, _span_text(spans)):
        assert SERVICE_TOKEN not in text


def test_create_app_configures_shared_logging_with_export_off() -> None:
    # Arrange
    scraper = OfficialStandingsScraper(_http_client())

    # Act
    with _app(scraper):
        state = current_state()

    # Assert
    assert state is not None
    assert state.service == "scraping"
    assert state.exporting is False


def test_request_attributes_template_hides_slugs() -> None:
    # Arrange / Act
    attributes = _request_attributes("https://www.futbolfantasy.com/jugadores/hugo-sotelo/x")

    # Assert
    assert attributes == {
        "server.address": "www.futbolfantasy.com",
        "http.request.method": "GET",
        "url.template": "/jugadores/{segment}/{segment}",
    }


def test_observability_settings_defaults_are_pipe_lines_without_export() -> None:
    # Arrange
    settings = Settings(_env_file=None, log_level="warning")

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.log_format is LogFormat.PIPE
    assert shared.log_level == "WARNING"
    assert shared.otel_service_name == "laliga-fantasy-builder-scraping"
    assert shared.export_enabled is False


def test_configure_cli_writes_lines_to_stderr(capsys: pytest.CaptureFixture[str]) -> None:
    # Arrange
    configure_cli()

    # Act
    logging.getLogger("fantasy_scraping.cli").warning("cli line")

    # Assert
    captured = capsys.readouterr()
    assert "cli line" in captured.err
    assert "cli line" not in captured.out


# ---- Error paths ---- #


async def test_client_failure_propagates_and_marks_span(span_exporter: Any) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        if str(request.url) == ROBOTS_URL:
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        return httpx.Response(404, text="gone")

    client = _http_client(handler)

    # Act
    try:
        with pytest.raises(Exception) as caught:
            await client.get(STANDINGS_URL)
    finally:
        await client.aclose()

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["error.type"] == type(caught.value).__name__
    assert "http.response.status_code" not in span.attributes


def test_unauthorized_scrape_logs_no_token(pipe_logs: Any) -> None:
    # Arrange
    scraper = OfficialStandingsScraper(_http_client())

    with _app(scraper) as app:
        # Act
        response = app.get(
            "/internal/scrape/standings", headers={"X-Service-Token": "wrong-token-value"}
        )

    # Assert
    assert response.status_code == 401
    assert "wrong-token-value" not in pipe_logs.text
    assert SERVICE_TOKEN not in pipe_logs.text


# ---- Edge cases ---- #


def test_health_probe_has_no_access_line(pipe_logs: Any) -> None:
    # Arrange
    scraper = OfficialStandingsScraper(_http_client())

    with _app(scraper) as app:
        # Act
        response = app.get("/health/live")

    # Assert
    assert response.status_code == 200
    assert "/health/live" not in pipe_logs.text
