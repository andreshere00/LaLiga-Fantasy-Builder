"""Shared logging and tracing for the LaLiga Fantasy Builder Python services.

Exports load on first use, so ``from fantasy_observability import traced`` does not import
the settings, formatters or OpenTelemetry. Short-lived processes such as the parser start
fast.
"""

from __future__ import annotations

import importlib
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from fantasy_observability.bootstrap import (
        configure_observability,
        current_state,
        flush,
        shutdown,
    )
    from fantasy_observability.context import (
        ContextFilter,
        current_call,
        current_request_id,
        current_trace_ids,
    )
    from fantasy_observability.formatter import JsonFormatter, LineLimits, PipeFormatter
    from fantasy_observability.http import http_event_hooks, url_template
    from fantasy_observability.meta import (
        Traced,
        TracedClient,
        TracedMeta,
        TracedRepository,
        TracedService,
        TracedWorker,
        traced_methods,
    )
    from fantasy_observability.redaction import RedactionFilter, redact_text, redact_value
    from fantasy_observability.settings import AppEnv, LogFormat, ObservabilitySettings
    from fantasy_observability.tracing import annotate, no_trace, traced

_EXPORTS: dict[str, str] = {
    "configure_observability": "fantasy_observability.bootstrap",
    "current_state": "fantasy_observability.bootstrap",
    "flush": "fantasy_observability.bootstrap",
    "shutdown": "fantasy_observability.bootstrap",
    "ContextFilter": "fantasy_observability.context",
    "current_call": "fantasy_observability.context",
    "current_request_id": "fantasy_observability.context",
    "current_trace_ids": "fantasy_observability.context",
    "JsonFormatter": "fantasy_observability.formatter",
    "LineLimits": "fantasy_observability.formatter",
    "PipeFormatter": "fantasy_observability.formatter",
    "http_event_hooks": "fantasy_observability.http",
    "url_template": "fantasy_observability.http",
    "Traced": "fantasy_observability.meta",
    "TracedClient": "fantasy_observability.meta",
    "TracedMeta": "fantasy_observability.meta",
    "TracedRepository": "fantasy_observability.meta",
    "TracedService": "fantasy_observability.meta",
    "TracedWorker": "fantasy_observability.meta",
    "traced_methods": "fantasy_observability.meta",
    "RedactionFilter": "fantasy_observability.redaction",
    "redact_text": "fantasy_observability.redaction",
    "redact_value": "fantasy_observability.redaction",
    "AppEnv": "fantasy_observability.settings",
    "LogFormat": "fantasy_observability.settings",
    "ObservabilitySettings": "fantasy_observability.settings",
    "annotate": "fantasy_observability.tracing",
    "no_trace": "fantasy_observability.tracing",
    "traced": "fantasy_observability.tracing",
}


def __getattr__(name: str) -> Any:
    """Import an exported name from its module on first access."""
    module = _EXPORTS.get(name)
    if module is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    value = getattr(importlib.import_module(module), name)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    """List the exported names."""
    return sorted(__all__)


__all__ = [
    "AppEnv",
    "ContextFilter",
    "JsonFormatter",
    "LineLimits",
    "LogFormat",
    "ObservabilitySettings",
    "PipeFormatter",
    "RedactionFilter",
    "Traced",
    "TracedClient",
    "TracedMeta",
    "TracedRepository",
    "TracedService",
    "TracedWorker",
    "annotate",
    "configure_observability",
    "current_call",
    "current_request_id",
    "current_state",
    "current_trace_ids",
    "flush",
    "http_event_hooks",
    "no_trace",
    "redact_text",
    "redact_value",
    "shutdown",
    "traced",
    "traced_methods",
    "url_template",
]
