"""Process-wide switches read on every traced call."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(slots=True)
class Runtime:
    """Mutable process state shared by the traced wrappers and the bootstrap.

    Attributes:
        trace_methods: Run the traced wrappers; false makes them pass-throughs.
        trace_signatures: Use the full signature in the method field.
        attribute_limit: Maximum length of a string span attribute.
        tracer: OpenTelemetry tracer, or ``None`` when no SDK provider is active.
    """

    trace_methods: bool = True
    trace_signatures: bool = True
    attribute_limit: int = 256
    tracer: Any | None = None


RUNTIME = Runtime()


def truncate_right(value: str, limit: int) -> str:
    """Cut a string to ``limit`` characters, ending with an ellipsis when cut.

    Args:
        value: Text to cap.
        limit: Maximum length, ellipsis included.

    Returns:
        The capped text.
    """
    if len(value) <= limit:
        return value
    return value[: max(limit - 1, 0)] + "…"


def truncate_left(value: str, limit: int) -> str:
    """Cut a string from the left so its end stays visible.

    Args:
        value: Text to cap.
        limit: Maximum length, ellipsis included.

    Returns:
        The capped text.
    """
    if len(value) <= limit:
        return value
    return "…" + value[len(value) - max(limit - 1, 0) :]
