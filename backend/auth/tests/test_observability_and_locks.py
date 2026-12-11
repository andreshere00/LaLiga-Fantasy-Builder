# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import base64
import json
import logging
import time
from typing import Any

import httpx
import pytest
from fantasy_auth.adapters.b2c_httpx import HttpxB2CClient
from fantasy_auth.adapters.fantasy_httpx import HttpxFantasyClient
from fantasy_auth.adapters.postgres import PostgresConnectionRepo
from fantasy_auth.adapters.vault_aesgcm import AesGcmTokenVault
from fantasy_auth.api.deps import build_container
from fantasy_auth.application.credentials import CredentialProvider
from fantasy_auth.application.pairing import PairingService
from fantasy_auth.config import Settings
from fantasy_auth.domain.errors import InvalidGrant, ValidationError
from fantasy_auth.domain.tokens import TokenBundle
from fantasy_auth.main import create_app
from fantasy_auth.observability import configure_cli, observability_settings
from fantasy_observability import LogFormat, current_state, redact_value, traced_methods
from fastapi.testclient import TestClient

_ENV_VARS = (
    "APP_ENV",
    "OTEL_EXPORTER_OTLP_ENDPOINT",
    "OTEL_SERVICE_NAME",
    "LOG_FORMAT",
    "LOG_LEVEL",
)
SECRETS = ("private-laliga", "private-id", "private-refresh", "svc-secret")


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in _ENV_VARS:
        monkeypatch.delenv(name, raising=False)


def _settings(**overrides: Any) -> Settings:
    values: dict[str, Any] = {
        "_env_file": None,
        "use_memory_store": True,
        "log_level": "info",
        "otel_exporter_otlp_endpoint": None,
        "otel_service_name": "test-auth",
    }
    values.update(overrides)
    return Settings(**values)


class _Identity:
    def validate(self, token: str) -> dict[str, str]:
        if token != "alice":
            raise ValidationError("invalid application token")
        return {"sub": token}


class _Jwks:
    async def validate(self, token: str, **kwargs: Any) -> dict[str, Any]:
        return {"sub": "manager", "nonce": kwargs.get("nonce")}


class _Fantasy:
    async def get_current_user(self, bearer: str) -> dict[str, str]:
        return {"id": "manager", "managerName": "Manager"}


@pytest.fixture
def client() -> Any:
    cfg = _settings(
        token_vault_key_base64=base64.b64encode(b"t" * 32).decode(),
        internal_service_token="svc-secret",
    )
    container = build_container(cfg, jwt_validator=_Identity())
    container.pairings._jwks = _Jwks()
    container.pairings._fantasy = _Fantasy()
    with TestClient(create_app(cfg, container), base_url="https://app.example.test") as client:
        yield client


def _complete_pairing(client: TestClient) -> httpx.Response:
    created = client.post("/laliga/pairings", headers={"Authorization": "Bearer alice"}).json()
    return client.post(
        f"/laliga/pairings/{created['pairing_id']}/complete",
        json={
            "secret": created["secret"],
            "token_response": {
                "access_token": "private-laliga",
                "id_token": "private-id",
                "refresh_token": "private-refresh",
                "expires_in": 3600,
            },
        },
    )


def _b2c(handler: Any) -> HttpxB2CClient:
    return HttpxB2CClient(
        client_id="client",
        signin_policy="policy",
        token_base_url="https://login.example.test/token",
        authorize_url="https://login.example.test/authorize",
        clock_now=lambda: 1_700_000_000,
        transport=httpx.MockTransport(handler),
    )


def _span_text(spans: Any) -> str:
    return json.dumps(
        [{"name": span.name, "attributes": dict(span.attributes or {})} for span in spans]
    )


# ---- Happy path ---- #


def test_observability_settings_defaults_are_pipe_lines_without_export() -> None:
    # Arrange
    settings = _settings()

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.log_format is LogFormat.PIPE
    assert shared.log_level == "INFO"
    assert shared.otel_service_name == "test-auth"
    assert shared.export_enabled is False


def test_observability_settings_legacy_endpoint_is_reduced_to_base() -> None:
    # Arrange
    settings = _settings(otel_exporter_otlp_endpoint="http://otel:4318/v1/traces")

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.otlp_base_endpoint == "http://otel:4318"


def test_observability_settings_log_json_selects_json_when_format_unset() -> None:
    # Arrange
    settings = _settings(log_json=True)

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.log_format is LogFormat.JSON


def test_create_app_configures_shared_logging_with_export_off(client: TestClient) -> None:
    # Arrange / Act
    state = current_state()

    # Assert
    assert state is not None
    assert state.service == "auth"
    assert state.exporting is False


def test_request_id_is_echoed_and_security_headers_kept(client: TestClient) -> None:
    # Arrange / Act
    response = client.get("/health", headers={"X-Request-Id": "req-123"})

    # Assert
    assert response.headers["X-Request-Id"] == "req-123"
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == "no-store"


def test_pairing_completion_logs_few_info_lines_without_secrets(
    client: TestClient, pipe_logs: Any, span_exporter: Any
) -> None:
    # Arrange / Act
    response = _complete_pairing(client)
    bearer = client.get(
        "/internal/laliga/bearer",
        headers={"Authorization": "Bearer alice", "X-Service-Token": "svc-secret"},
    )

    # Assert
    assert response.status_code == 200
    assert bearer.status_code == 200
    info = pipe_logs.at("INFO")
    assert any("POST /laliga/pairings/{pairing_id}/complete 200" in line for line in info)
    assert len(info) <= 10  # three requests together stay under one request's budget
    spans = span_exporter.get_finished_spans()
    assert any(span.name.startswith("PairingService.complete_pairing") for span in spans)
    for text in (pipe_logs.text, _span_text(spans)):
        for secret in SECRETS:
            assert secret not in text
        assert "Bearer alice" not in text


def test_auth_classes_trace_their_public_io_methods() -> None:
    # Arrange / Act / Assert
    assert traced_methods(HttpxB2CClient) == {"exchange_code", "refresh"}
    assert traced_methods(HttpxFantasyClient) == {"get_current_user"}
    assert traced_methods(AesGcmTokenVault) == {"seal", "open"}
    assert "complete_pairing" in traced_methods(PairingService)
    assert "get_valid_bearer" in traced_methods(CredentialProvider)
    assert traced_methods(PostgresConnectionRepo) == {"get", "save", "delete"}


async def test_exchange_code_emits_client_span_without_tokens(span_exporter: Any) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "access_token": "private-laliga",
                "id_token": "private-id",
                "refresh_token": "private-refresh",
                "expires_in": 3600,
            },
        )

    # Act
    bundle = await _b2c(handler).exchange_code(
        code="the-code", code_verifier="the-verifier", redirect_uri="app://cb"
    )

    # Assert
    assert bundle.access_token == "private-laliga"
    spans = span_exporter.get_finished_spans()
    assert [span.attributes["layer"] for span in spans] == ["client"]
    text = _span_text(spans)
    for secret in (*SECRETS, "the-code", "the-verifier"):
        assert secret not in text


def test_vault_round_trip_is_unchanged_by_tracing(span_exporter: Any) -> None:
    # Arrange
    vault = AesGcmTokenVault.from_base64(base64.b64encode(b"v" * 32).decode())
    bundle = TokenBundle(
        access_token="private-laliga",
        id_token="private-id",
        refresh_token="private-refresh",
        expires_on=int(time.time()) + 3600,
        expires_in=3600,
        client_id="client",
        policy="policy",
        scope="openid",
    )

    # Act
    opened = vault.open(vault.seal(bundle))

    # Assert
    assert opened == bundle
    assert "private" not in _span_text(span_exporter.get_finished_spans())


def test_configure_cli_writes_lines_to_stderr(capsys: pytest.CaptureFixture[str]) -> None:
    # Arrange
    configure_cli()

    # Act
    logging.getLogger("fantasy_auth.cli").warning("cli line")

    # Assert
    captured = capsys.readouterr()
    assert "cli line" in captured.err
    assert "cli line" not in captured.out


def test_redact_value_masks_secrets() -> None:
    # Arrange / Act / Assert
    assert redact_value("access_token", "secret") == "[REDACTED]"
    assert redact_value("X-Request-Id", "abc") == "abc"


async def test_memory_rate_limiter_allows_under_limit() -> None:
    from fantasy_auth.adapters.memory import MemoryRateLimiter

    # Arrange
    limiter = MemoryRateLimiter()

    # Act
    allowed = await limiter.allow("ip:1", limit=2, window_seconds=60)

    # Assert
    assert allowed is True


async def test_memory_refresh_lock_acquire_and_release() -> None:
    from fantasy_auth.adapters.redis import MemoryRefreshLock

    # Arrange
    lock = MemoryRefreshLock()

    # Act
    first = await lock.acquire("u1")
    second = await lock.acquire("u1")
    await lock.release("u1")
    third = await lock.acquire("u1")

    # Assert
    assert first is True
    assert second is False
    assert third is True


# ---- Error paths ---- #


async def test_exchange_code_invalid_grant_propagates_and_marks_span(span_exporter: Any) -> None:
    # Arrange
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": "invalid_grant"})

    # Act
    with pytest.raises(InvalidGrant):
        await _b2c(handler).exchange_code(
            code="the-code", code_verifier="the-verifier", redirect_uri="app://cb"
        )

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["error.type"] == "InvalidGrant"
    assert span.attributes["outcome"] == "error"


async def test_memory_rate_limiter_blocks_over_limit() -> None:
    from fantasy_auth.adapters.memory import MemoryRateLimiter

    # Arrange
    limiter = MemoryRateLimiter()
    await limiter.allow("ip:2", limit=1, window_seconds=60)

    # Act
    blocked = await limiter.allow("ip:2", limit=1, window_seconds=60)

    # Assert
    assert blocked is False


# ---- Edge cases ---- #


def test_malformed_request_id_is_replaced(client: TestClient) -> None:
    # Arrange / Act
    response = client.get("/health", headers={"X-Request-Id": "bad id\twith tab"})

    # Assert
    assert response.headers["X-Request-Id"] != "bad id\twith tab"
    assert len(response.headers["X-Request-Id"]) == 32


def test_observability_settings_env_values_win(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    monkeypatch.setenv("LOG_FORMAT", "pipe")
    monkeypatch.setenv("OTEL_SERVICE_NAME", "from-env")
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://env:4318")
    settings = _settings(log_json=True, otel_exporter_otlp_endpoint="http://cfg:4318")

    # Act
    shared = observability_settings(settings, env_file=None)

    # Assert
    assert shared.log_format is LogFormat.PIPE
    assert shared.otel_service_name == "from-env"
    assert shared.otlp_base_endpoint == "http://env:4318"
