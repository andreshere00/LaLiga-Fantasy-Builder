"""Logging and tracing setup for the scraping service, on top of ``fantasy_observability``."""

from __future__ import annotations

import sys
from typing import Any

from fantasy_observability import LogFormat, ObservabilitySettings, configure_observability
from fantasy_observability.bootstrap import ObservabilityState

from fantasy_scraping.config import Settings

SERVICE = "scraping"
CLI_SERVICE = "scraping-cli"


def observability_settings(
    settings: Settings, env_file: str | None = ".env"
) -> ObservabilitySettings:
    """Build the shared settings, letting the scraping settings fill what the environment omits.

    The environment and ``env_file`` (``APP_ENV``, ``OTEL_ENABLED``, ``LOG_FORMAT``, the
    ``LOG_MAX_*`` caps) are read first, the same way the scraping settings read them. The scraping
    settings then supply the log level, and the service name and OTLP endpoint when those
    are unset. The legacy ``LOG_JSON=true`` selects JSON lines only when ``LOG_FORMAT`` is
    unset.

    Args:
        settings: Scraping settings.
        env_file: Dotenv file to read, or ``None`` for the process environment only.

    Returns:
        Settings for :func:`fantasy_observability.configure_observability`.
    """
    shared = ObservabilitySettings(  # type: ignore[call-arg]
        _env_file=env_file, _env_file_encoding="utf-8"
    )
    update: dict[str, Any] = {
        "log_level": settings.log_level.strip().upper() or "INFO",
        "otel_service_name": shared.otel_service_name or settings.otel_service_name,
    }
    endpoint = (settings.otel_exporter_otlp_endpoint or "").strip()
    if shared.otel_exporter_otlp_endpoint is None and endpoint:
        update["otel_exporter_otlp_endpoint"] = endpoint
    if "log_format" not in shared.model_fields_set and settings.log_json:
        update["log_format"] = LogFormat.JSON
    return shared.model_copy(update=update)


def configure(settings: Settings, app: Any | None = None) -> ObservabilityState:
    """Configure logging and, when enabled, OTLP export for the scraping process.

    Args:
        settings: Scraping settings.
        app: FastAPI application to instrument.

    Returns:
        The active observability state.
    """
    return configure_observability(SERVICE, observability_settings(settings), app=app)


def configure_cli() -> ObservabilityState:
    """Configure logging for a scraping CLI: lines go to stderr so stdout stays clean.

    Returns:
        The active observability state.
    """
    return configure_observability(
        CLI_SERVICE,
        observability_settings(Settings()),
        stream=sys.stderr,
    )
