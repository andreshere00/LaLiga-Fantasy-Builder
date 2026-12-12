"""Logging and tracing setup for the API service, on top of ``fantasy_observability``."""

from __future__ import annotations

import asyncio
import contextlib
import functools
import signal
import sys
from collections.abc import Callable
from typing import Any

from fantasy_observability import (
    LogFormat,
    ObservabilitySettings,
    configure_observability,
    flush,
    traced,
)
from fantasy_observability.bootstrap import ObservabilityState

from fantasy_api.config import Settings

SERVICE = "api"
CLI_SERVICE = "api-cli"


def observability_settings(
    settings: Settings, env_file: str | None = ".env", *, service_name: str | None = None
) -> ObservabilitySettings:
    """Build the shared settings, letting the API settings fill what the environment omits.

    The environment and ``env_file`` (``APP_ENV``, ``OTEL_ENABLED``, ``LOG_FORMAT``, the
    ``LOG_MAX_*`` caps) are read first, the same way the API settings read them. The API
    settings then supply the log level, and the service name and OTLP endpoint when those
    are unset. The legacy ``LOG_JSON=true`` selects JSON lines only when ``LOG_FORMAT`` is
    unset.

    Args:
        settings: API settings.
        env_file: Dotenv file to read, or ``None`` for the process environment only.
        service_name: ``service.name`` to use instead of the API's when the environment
            sets none.

    Returns:
        Settings for :func:`fantasy_observability.configure_observability`.
    """
    shared = ObservabilitySettings(  # type: ignore[call-arg]
        _env_file=env_file, _env_file_encoding="utf-8"
    )
    update: dict[str, Any] = {
        "log_level": settings.log_level.strip().upper() or "INFO",
        "otel_service_name": shared.otel_service_name or service_name or settings.otel_service_name,
    }
    endpoint = (settings.otel_exporter_otlp_endpoint or "").strip()
    if shared.otel_exporter_otlp_endpoint is None and endpoint:
        update["otel_exporter_otlp_endpoint"] = endpoint
    if "log_format" not in shared.model_fields_set and settings.log_json:
        update["log_format"] = LogFormat.JSON
    return shared.model_copy(update=update)


def configure(settings: Settings, app: Any | None = None) -> ObservabilityState:
    """Configure logging and, when enabled, OTLP export for the API process.

    Args:
        settings: API settings.
        app: FastAPI application to instrument.

    Returns:
        The active observability state.
    """
    return configure_observability(SERVICE, observability_settings(settings), app=app)


def configure_worker(settings: Settings, service: str) -> ObservabilityState:
    """Configure logging and, when enabled, OTLP export for a standalone API worker.

    Args:
        settings: API settings.
        service: Short worker name, such as ``auto-market-worker``. It also becomes
            ``laliga-fantasy-builder-<service>`` when ``OTEL_SERVICE_NAME`` is unset.

    Returns:
        The active observability state.
    """
    shared = observability_settings(settings, service_name=f"laliga-fantasy-builder-{service}")
    return configure_observability(service, shared)


def cancel_on_sigterm() -> None:
    """Cancel the running task on SIGTERM, so a worker's ``finally`` closes and flushes.

    Call it from the worker's main coroutine. It does nothing where the loop cannot take
    signal handlers (no running loop, another thread, or Windows).
    """
    with contextlib.suppress(NotImplementedError, RuntimeError):
        task = asyncio.current_task()
        if task is not None:
            asyncio.get_running_loop().add_signal_handler(signal.SIGTERM, task.cancel)


def configure_cli(settings: Settings | None = None) -> ObservabilityState:
    """Configure logging on stderr for an API CLI, so stdout carries only its output.

    Args:
        settings: API settings; read from the environment when omitted.

    Returns:
        The active observability state.
    """
    shared = observability_settings(
        settings or Settings(), service_name=f"laliga-fantasy-builder-{CLI_SERVICE}"
    )
    return configure_observability(CLI_SERVICE, shared, stream=sys.stderr)


def cli_command[**P](command: str) -> Callable[[Callable[P, int]], Callable[P, int]]:
    """Wrap a CLI ``main``: stderr logging, one root span per run, and a flush before exit.

    The span is named ``cli.<command>`` and logs one INFO completion line. Arguments and the
    exit code are not recorded. Exceptions propagate unchanged.

    Args:
        command: Command name, such as ``fantasy-teams``.

    Returns:
        A decorator for the CLI entry point.
    """

    def decorate(main: Callable[P, int]) -> Callable[P, int]:
        traced_main = traced(name=f"cli.{command}", level="INFO", layer="cli")(main)

        @functools.wraps(main)
        def run(*args: P.args, **kwargs: P.kwargs) -> int:
            configure_cli()
            try:
                return traced_main(*args, **kwargs)
            finally:
                flush()

        run.__cli_command__ = command  # type: ignore[attr-defined]
        return run

    return decorate
