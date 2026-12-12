# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import json
from typing import Any

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fantasy_api.api.deps import set_container
from fantasy_api.clients.scouting_auth import ScoutingAuthClient
from fantasy_api.clients.scraping import ScrapingClient
from fantasy_api.config import Settings
from fantasy_api.domain.errors import UpstreamError
from fantasy_api.main import _record_error, create_app
from fantasy_api.observability import observability_settings
from fantasy_observability import LogFormat, current_state
from fantasy_observability.context import bind_request_id, reset_request_id
from fantasy_observability.runtime import RUNTIME
from fastapi.testclient import TestClient
from jwt_mint import mint_internal_jwt
from pydantic import SecretStr
from test_container import (
    TEST_LALIGA_BEARER,
    TEST_SERVICE_TOKEN,
    build_test_container,
    default_auth_ok_handler,
)

REQUEST_ID = "req-obs-123"


@pytest.fixture(scope="module")
def rsa_pems() -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    public_pem = (
        key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode()
    )
    return private_pem, public_pem


def _client(public_pem: str, seen: dict[str, str]) -> TestClient:
    def auth_handler(request: httpx.Request) -> httpx.Response:
        seen["auth_request_id"] = request.headers.get("X-Request-Id", "")
        return default_auth_ok_handler(request)

    def fantasy_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[{"id": "lg-1", "name": "Liga"}])

    container = build_test_container(
        public_pem,
        auth_handler=httpx.MockTransport(auth_handler),
        fantasy_handler=httpx.MockTransport(fantasy_handler),
    )
    app = create_app(settings=container.settings, container=container)
    set_container(container)
    return TestClient(app)


def _span_text(spans: Any) -> str:
    return json.dumps(
        [{"name": span.name, "attributes": dict(span.attributes or {})} for span in spans]
    )


# ---- Happy path ---- #


def test_route_echoes_request_id_and_forwards_it_to_auth(
    rsa_pems: tuple[str, str], pipe_logs: Any, span_exporter: Any
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    seen: dict[str, str] = {}

    with _client(public_pem, seen) as client:
        # Act
        response = client.get(
            "/leagues",
            headers={"Authorization": f"Bearer {token}", "X-Request-Id": REQUEST_ID},
        )

    # Assert
    assert response.status_code == 200
    assert response.headers["X-Request-Id"] == REQUEST_ID
    assert seen["auth_request_id"] == REQUEST_ID
    info = pipe_logs.at("INFO")
    assert any("GET /leagues 200" in line for line in info)
    assert len(info) <= 10
    spans = span_exporter.get_finished_spans()
    assert any(span.attributes.get("layer") == "route" for span in spans)
    for text in (pipe_logs.text, _span_text(spans)):
        assert TEST_LALIGA_BEARER not in text
        assert TEST_SERVICE_TOKEN not in text
        assert token not in text


def test_create_app_configures_shared_logging_with_export_off(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    _, public_pem = rsa_pems

    # Act
    with _client(public_pem, {}):
        state = current_state()

    # Assert
    assert state is not None
    assert state.service == "api"
    assert state.exporting is False


async def test_scraping_client_forwards_request_id() -> None:
    # Arrange
    seen: dict[str, str] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        seen["request_id"] = request.headers.get("X-Request-Id", "")
        return httpx.Response(200, json={"ok": True})

    client = ScrapingClient(
        base_url="http://scraping.test",
        service_token=SecretStr("scraping-token"),
        timeout_seconds=5.0,
        transport=httpx.MockTransport(handler),
    )
    token = bind_request_id(REQUEST_ID)

    # Act
    try:
        await client.get_json("/internal/players/futbolfantasy", {"player_name": "a"})
    finally:
        reset_request_id(token)
        await client.aclose()

    # Assert
    assert seen["request_id"] == REQUEST_ID


async def test_scouting_auth_client_forwards_request_id() -> None:
    # Arrange
    seen: dict[str, str] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        seen["request_id"] = request.headers.get("X-Request-Id", "")
        return httpx.Response(200, json={"grant_id": "g" * 32})

    client = ScoutingAuthClient(
        "http://auth.test", "svc", "worker", transport=httpx.MockTransport(handler)
    )
    token = bind_request_id(REQUEST_ID)

    # Act
    try:
        grant = await client.create("jwt", "league-1")
    finally:
        reset_request_id(token)
        await client.aclose()

    # Assert
    assert grant == "g" * 32
    assert seen["request_id"] == REQUEST_ID


def test_observability_settings_defaults_are_pipe_lines_without_export() -> None:
    # Arrange
    settings = Settings(_env_file=None, log_level="debug")

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.log_format is LogFormat.PIPE
    assert shared.log_level == "DEBUG"
    assert shared.otel_service_name == "laliga-fantasy-builder-api"
    assert shared.export_enabled is False


# ---- Error paths ---- #


def test_record_error_upstream_failure_marks_active_span(span_exporter: Any) -> None:
    # Arrange
    exc = UpstreamError("fantasy down", status_code=502, category="upstream_error")

    # Act
    with RUNTIME.tracer.start_as_current_span("server"):
        _record_error(exc, 502)

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["error.type"] == "UpstreamError"
    assert span.status.status_code.name == "ERROR"


def test_record_error_client_error_keeps_span_status(span_exporter: Any) -> None:
    # Arrange
    exc = UpstreamError("not linked", status_code=404, category="not_found")

    # Act
    with RUNTIME.tracer.start_as_current_span("server"):
        _record_error(exc, 404)

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["error.type"] == "UpstreamError"
    assert span.status.status_code.name == "UNSET"


# ---- Edge cases ---- #


def test_health_check_has_no_access_line(rsa_pems: tuple[str, str], pipe_logs: Any) -> None:
    # Arrange
    _, public_pem = rsa_pems

    with _client(public_pem, {}) as client:
        # Act
        response = client.get("/health")

    # Assert
    assert response.status_code == 200
    assert "X-Request-Id" in response.headers
    assert "GET /health" not in pipe_logs.text


def test_record_error_without_recording_span_is_a_no_op() -> None:
    # Arrange / Act / Assert
    _record_error(UpstreamError("x", status_code=502, category="upstream_error"), 502)
