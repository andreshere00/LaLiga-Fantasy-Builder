"""One call that sets up console logging and, when enabled, OTLP export."""

from __future__ import annotations

import atexit
import logging
import sys
from dataclasses import dataclass, field
from importlib import metadata
from typing import Any, TextIO

from fantasy_observability.context import ContextFilter
from fantasy_observability.formatter import JsonFormatter, LineLimits, PipeFormatter
from fantasy_observability.redaction import RedactionFilter
from fantasy_observability.runtime import RUNTIME
from fantasy_observability.settings import LogFormat, ObservabilitySettings

_LOGGER = logging.getLogger("fantasy_observability")
_HANDLER_MARK = "_fantasy_observability_handler"
_NOISY_LOGGERS = ("httpx", "httpcore", "hpack", "asyncio", "urllib3")
HEALTH_PATHS = (
    "/health",
    "/health/live",
    "/health/ready",
    "/healthz",
    "/ready",
    "/readyz",
    "/livez",
)


@dataclass(slots=True)
class ObservabilityState:
    """What :func:`configure_observability` installed, so it can be undone.

    Attributes:
        service: Service name.
        settings: Settings in effect.
        handlers: Root handlers added by the bootstrap.
        tracer_provider: SDK tracer provider when export is on.
        logger_provider: SDK logger provider when export is on.
    """

    service: str
    settings: ObservabilitySettings
    handlers: list[logging.Handler] = field(default_factory=list)
    tracer_provider: Any | None = None
    logger_provider: Any | None = None

    @property
    def exporting(self) -> bool:
        """Whether OTLP exporters were created."""
        return self.tracer_provider is not None


_state: ObservabilityState | None = None


def current_state() -> ObservabilityState | None:
    """Return the active configuration, if :func:`configure_observability` ran."""
    return _state


def console_handler(
    settings: ObservabilitySettings,
    stream: TextIO | None = None,
) -> logging.Handler:
    """Build a console handler with the configured format, caps and filters.

    Args:
        settings: Observability settings.
        stream: Output stream; defaults to stdout.

    Returns:
        The handler.
    """
    handler = logging.StreamHandler(stream or sys.stdout)
    limits = LineLimits.from_settings(settings)
    formatter = (
        JsonFormatter(limits) if settings.log_format is LogFormat.JSON else PipeFormatter(limits)
    )
    handler.setFormatter(formatter)
    handler.addFilter(ContextFilter())
    handler.addFilter(RedactionFilter())
    setattr(handler, _HANDLER_MARK, True)
    return handler


def _service_version(service: str, version: str | None) -> str:
    """Return the explicit version or the installed distribution version."""
    if version:
        return version
    for candidate in (service, f"laliga-fantasy-builder-{service}"):
        try:
            return metadata.version(candidate)
        except metadata.PackageNotFoundError:
            continue
    return "unknown"


def _instrument(app: Any | None) -> None:
    """Instrument FastAPI, httpx, asyncpg and redis when their instrumentors exist."""
    if app is not None:
        try:
            from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
        except ImportError:
            pass
        else:
            FastAPIInstrumentor.instrument_app(app, excluded_urls=",".join(HEALTH_PATHS))
    for module_name, class_name in (
        ("opentelemetry.instrumentation.httpx", "HTTPXClientInstrumentor"),
        ("opentelemetry.instrumentation.asyncpg", "AsyncPGInstrumentor"),
        ("opentelemetry.instrumentation.redis", "RedisInstrumentor"),
    ):
        try:
            module = __import__(module_name, fromlist=[class_name])
        except ImportError:
            continue
        instrumentor = getattr(module, class_name)()
        if not instrumentor.is_instrumented_by_opentelemetry:
            instrumentor.instrument()


def _log_modules() -> tuple[Any, Any, Any, Any, Any]:
    """Import the OpenTelemetry log classes from their stable or older private modules."""
    try:
        from opentelemetry.exporter.otlp.proto.http.log_exporter import OTLPLogExporter
        from opentelemetry.instrumentation.logging.handler import LoggingHandler
        from opentelemetry.logs import set_logger_provider
        from opentelemetry.sdk.logs import LoggerProvider
        from opentelemetry.sdk.logs.export import BatchLogRecordProcessor
    except ImportError:  # pragma: no cover - OpenTelemetry before 1.46
        from opentelemetry._logs import set_logger_provider
        from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
        from opentelemetry.sdk._logs import LoggerProvider, LoggingHandler
        from opentelemetry.sdk._logs.export import BatchLogRecordProcessor
    return (
        set_logger_provider,
        OTLPLogExporter,
        LoggerProvider,
        LoggingHandler,
        BatchLogRecordProcessor,
    )


def _start_export(state: ObservabilityState, version: str | None) -> None:
    """Create the tracer and logger providers with OTLP/HTTP exporters."""
    settings = state.settings
    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import SpanLimits, TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        logs = _log_modules()
    except ImportError:
        _LOGGER.warning("OpenTelemetry export requested but its packages are not installed")
        return
    set_logger_provider, log_exporter_type, logger_provider_type, handler_type, processor_type = (
        logs
    )

    resource = Resource.create(
        {
            "service.name": settings.otel_service_name or state.service,
            "service.version": _service_version(state.service, version),
            "deployment.environment": settings.app_env.value,
        }
    )
    base = settings.otlp_base_endpoint
    span_exporter = OTLPSpanExporter(endpoint=f"{base}/v1/traces") if base else OTLPSpanExporter()
    log_exporter = log_exporter_type(endpoint=f"{base}/v1/logs") if base else log_exporter_type()

    tracer_provider = TracerProvider(
        resource=resource,
        span_limits=SpanLimits(max_attribute_length=settings.otel_attribute_value_length_limit),
    )
    tracer_provider.add_span_processor(BatchSpanProcessor(span_exporter))
    trace.set_tracer_provider(tracer_provider)

    logger_provider = logger_provider_type(resource=resource)
    logger_provider.add_log_record_processor(processor_type(log_exporter))
    set_logger_provider(logger_provider)

    otlp_handler = handler_type(level=logging.NOTSET, logger_provider=logger_provider)
    otlp_handler.addFilter(ContextFilter())
    otlp_handler.addFilter(RedactionFilter())
    setattr(otlp_handler, _HANDLER_MARK, True)
    logging.getLogger().addHandler(otlp_handler)

    state.handlers.append(otlp_handler)
    state.tracer_provider = tracer_provider
    state.logger_provider = logger_provider
    RUNTIME.tracer = tracer_provider.get_tracer("fantasy_observability")


def configure_observability(
    service: str,
    settings: ObservabilitySettings | None = None,
    app: Any | None = None,
    *,
    version: str | None = None,
    stream: TextIO | None = None,
) -> ObservabilityState:
    """Set up logging and, when enabled, OpenTelemetry export for one process.

    Installs a console handler (pipe or JSON format, field caps, context and redaction
    filters) on the root logger. When export is on (``OTEL_ENABLED``, or production by
    default) it also creates tracer and logger providers with OTLP/HTTP exporters,
    activates spans for traced methods and instruments FastAPI, httpx, asyncpg and redis.
    Calling it again returns the existing state; call :func:`shutdown` first to change it.

    Args:
        service: Short service name, also the default ``service.name``.
        settings: Settings; read from the environment when omitted.
        app: FastAPI application to instrument.
        version: ``service.version``; read from the installed distribution when omitted.
        stream: Console stream; stdout by default. CLIs pass ``sys.stderr``.

    Returns:
        The active state.
    """
    global _state
    if _state is not None:
        return _state
    settings = settings or ObservabilitySettings()
    state = ObservabilityState(service=service, settings=settings)

    RUNTIME.trace_methods = settings.trace_methods
    RUNTIME.trace_signatures = settings.trace_signatures
    RUNTIME.attribute_limit = settings.otel_attribute_value_length_limit

    root = logging.getLogger()
    for handler in list(root.handlers):
        if getattr(handler, _HANDLER_MARK, False):
            root.removeHandler(handler)
    handler = console_handler(settings, stream)
    root.addHandler(handler)
    root.setLevel(settings.log_level)
    state.handlers.append(handler)
    for name in _NOISY_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)

    if settings.export_enabled:
        _start_export(state, version)
        if state.exporting:
            _instrument(app)
            atexit.register(shutdown)
    _state = state
    _LOGGER.debug(
        "observability configured for %s (export %s)",
        service,
        "on" if state.exporting else "off",
    )
    return state


def flush(timeout_millis: int = 5000) -> None:
    """Flush pending spans and log records without shutting down.

    Args:
        timeout_millis: Maximum time to wait per provider.
    """
    if _state is not None:
        _flush_state(_state, timeout_millis)


def _flush_state(state: ObservabilityState, timeout_millis: int) -> None:
    """Force-flush the providers of one state."""
    if state.tracer_provider is not None:
        state.tracer_provider.force_flush(timeout_millis)
    if state.logger_provider is not None:
        state.logger_provider.force_flush(timeout_millis)


def shutdown() -> None:
    """Flush and stop the exporters, and remove the handlers the bootstrap added."""
    global _state
    state = _state
    if state is None:
        return
    _state = None
    _flush_state(state, 5000)
    root = logging.getLogger()
    for handler in state.handlers:
        root.removeHandler(handler)
    if state.tracer_provider is not None:
        state.tracer_provider.shutdown()
    if state.logger_provider is not None:
        state.logger_provider.shutdown()
    RUNTIME.tracer = None
