# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import io
import json
import logging
import sys
from typing import Any

import pytest

from fantasy_observability import bootstrap
from fantasy_observability.bootstrap import (
    configure_observability,
    console_handler,
    current_state,
    flush,
    shutdown,
)
from fantasy_observability.runtime import RUNTIME
from fantasy_observability.settings import ObservabilitySettings


class _FakeProvider:
    def __init__(self) -> None:
        self.calls: list[str] = []

    def force_flush(self, timeout_millis: int = 0) -> bool:
        self.calls.append("flush")
        return True

    def shutdown(self) -> None:
        self.calls.append("shutdown")

    def get_tracer(self, name: str) -> str:
        return f"tracer:{name}"


def _settings(**overrides: Any) -> ObservabilitySettings:
    values: dict[str, Any] = {"app_env": "local", "otel_enabled": None}
    values.update(overrides)
    return ObservabilitySettings(**values)


# ---- Happy path ---- #


def test_configure_observability_local_prints_pipe_lines_without_export() -> None:
    # Arrange
    stream = io.StringIO()

    # Act
    state = configure_observability("svc", _settings(), stream=stream)
    logging.getLogger("svc").info("ready")

    # Assert
    assert state.exporting is False
    assert state.tracer_provider is None
    assert RUNTIME.tracer is None
    line = stream.getvalue().strip().splitlines()[-1]
    assert line.split(" | ")[4:6] == ["INFO", "ready"]


def test_configure_observability_json_format_renders_json() -> None:
    # Arrange
    stream = io.StringIO()

    # Act
    configure_observability("svc", _settings(log_format="json"), stream=stream)
    logging.getLogger("svc").warning("careful")

    # Assert
    assert json.loads(stream.getvalue().splitlines()[-1])["message"] == "careful"


def test_configure_observability_is_idempotent() -> None:
    # Arrange
    first = configure_observability("svc", _settings())

    # Act
    second = configure_observability("other", _settings(log_level="DEBUG"))

    # Assert
    assert second is first
    marked = [h for h in logging.getLogger().handlers if getattr(h, bootstrap._HANDLER_MARK, False)]
    assert len(marked) == 1


def test_configure_observability_applies_runtime_switches() -> None:
    # Arrange / Act
    configure_observability(
        "svc",
        _settings(
            trace_methods=False, trace_signatures=False, otel_attribute_value_length_limit=99
        ),
    )

    # Assert
    assert (RUNTIME.trace_methods, RUNTIME.trace_signatures, RUNTIME.attribute_limit) == (
        False,
        False,
        99,
    )


def test_configure_observability_quiets_noisy_loggers() -> None:
    # Arrange / Act
    configure_observability("svc", _settings())

    # Assert
    assert logging.getLogger("httpx").level == logging.WARNING


def test_configure_observability_export_on_creates_providers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Arrange
    instrumented: list[Any] = []
    monkeypatch.setattr(bootstrap, "_instrument", instrumented.append)
    app = object()

    # Act
    state = configure_observability(
        "svc",
        _settings(otel_enabled=True, otel_exporter_otlp_endpoint="http://collector:4318/v1/traces"),
        app=app,
        version="1.2.3",
    )

    # Assert
    try:
        assert state.exporting is True
        assert state.logger_provider is not None
        resource = state.tracer_provider.resource.attributes
        assert resource["service.name"] == "svc"
        assert resource["service.version"] == "1.2.3"
        assert resource["deployment.environment"] == "local"
        exporter = state.tracer_provider._active_span_processor._span_processors[0].span_exporter
        assert exporter._endpoint == "http://collector:4318/v1/traces"
        assert RUNTIME.tracer is not None
        assert instrumented == [app]
    finally:
        shutdown()
    assert RUNTIME.tracer is None
    assert current_state() is None


def test_configure_observability_export_without_endpoint_uses_exporter_default(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Arrange
    monkeypatch.setattr(bootstrap, "_instrument", lambda app: None)

    # Act
    state = configure_observability(
        "svc", _settings(app_env="production", otel_service_name="named-svc")
    )

    # Assert
    try:
        assert state.exporting is True
        assert state.tracer_provider.resource.attributes["service.name"] == "named-svc"
    finally:
        shutdown()


def test_flush_and_shutdown_call_providers() -> None:
    # Arrange
    configure_observability("svc", _settings())
    state = current_state()
    assert state is not None
    tracer_provider, logger_provider = _FakeProvider(), _FakeProvider()
    state.tracer_provider, state.logger_provider = tracer_provider, logger_provider

    # Act
    flush()
    shutdown()

    # Assert
    assert tracer_provider.calls == ["flush", "flush", "shutdown"]
    assert logger_provider.calls == ["flush", "flush", "shutdown"]


def test_console_handler_writes_to_given_stream() -> None:
    # Arrange
    stream = io.StringIO()
    handler = console_handler(_settings(), stream)
    logger = logging.getLogger("console-test")
    logger.addHandler(handler)
    logger.propagate = False

    # Act
    try:
        logger.error("to stream")
    finally:
        logger.removeHandler(handler)
        logger.propagate = True

    # Assert
    assert "| ERROR | to stream | -" in stream.getvalue()


def test_instrument_without_app_instruments_installed_clients() -> None:
    # Arrange
    from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor

    instrumentor = HTTPXClientInstrumentor()

    # Act
    try:
        bootstrap._instrument(None)
        bootstrap._instrument(None)

        # Assert
        assert instrumentor.is_instrumented_by_opentelemetry
    finally:
        instrumentor.uninstrument()


def test_instrument_app_instruments_fastapi() -> None:
    # Arrange
    from fastapi import FastAPI

    app = FastAPI()

    # Act
    bootstrap._instrument(app)

    # Assert
    assert getattr(app, "_is_instrumented_by_opentelemetry", False) is True
    from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor

    HTTPXClientInstrumentor().uninstrument()


def test_service_version_reads_installed_distribution() -> None:
    # Arrange / Act / Assert
    assert bootstrap._service_version("fantasy-observability", None) == "0.1.0"
    assert bootstrap._service_version("does-not-exist", None) == "unknown"


# ---- Error paths ---- #


def test_configure_observability_missing_otel_sdk_keeps_console(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Arrange
    monkeypatch.setitem(sys.modules, "opentelemetry.sdk.resources", None)
    stream = io.StringIO()

    # Act
    state = configure_observability("svc", _settings(otel_enabled=True), stream=stream)

    # Assert
    assert state.exporting is False
    assert "packages are not installed" in stream.getvalue()


def test_instrument_missing_instrumentors_is_skipped(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    for name in (
        "opentelemetry.instrumentation.fastapi",
        "opentelemetry.instrumentation.httpx",
        "opentelemetry.instrumentation.asyncpg",
        "opentelemetry.instrumentation.redis",
    ):
        monkeypatch.setitem(sys.modules, name, None)

    # Act / Assert
    bootstrap._instrument(object())


# ---- Edge cases ---- #


def test_flush_and_shutdown_without_configuration_do_nothing() -> None:
    # Arrange / Act / Assert
    flush()
    shutdown()
    assert current_state() is None
