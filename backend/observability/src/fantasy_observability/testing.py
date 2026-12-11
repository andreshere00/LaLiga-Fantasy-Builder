"""Pytest fixtures that capture spans in memory and log lines in pipe format.

Load them from a service ``conftest.py`` with
``pytest_plugins = ["fantasy_observability.testing"]``.
"""

from __future__ import annotations

import io
import logging
from collections.abc import Iterator
from typing import Any

import pytest

from fantasy_observability.context import ContextFilter
from fantasy_observability.formatter import LineLimits, PipeFormatter
from fantasy_observability.redaction import RedactionFilter
from fantasy_observability.runtime import RUNTIME

_provider: Any | None = None
_exporter: Any | None = None


def _memory_provider() -> tuple[Any, Any]:
    """Create (once per process) an SDK provider that exports to memory."""
    global _provider, _exporter
    if _provider is None:
        from opentelemetry import trace
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import SimpleSpanProcessor
        from opentelemetry.sdk.trace.export.in_memory_span_exporter import (
            InMemorySpanExporter,
        )

        _exporter = InMemorySpanExporter()
        _provider = TracerProvider()
        _provider.add_span_processor(SimpleSpanProcessor(_exporter))
        trace.set_tracer_provider(_provider)
    return _provider, _exporter


class LogCapture:
    """Pipe-formatted log lines captured during a test."""

    def __init__(self, stream: io.StringIO) -> None:
        self._stream = stream

    @property
    def lines(self) -> list[str]:
        """Captured lines, oldest first."""
        return [line for line in self._stream.getvalue().splitlines() if line]

    def at(self, level: str) -> list[str]:
        """Captured lines of one level (``INFO``, ``ERROR`` ...)."""
        return [line for line in self.lines if f" | {level.upper()} | " in line]

    @property
    def text(self) -> str:
        """All captured output."""
        return self._stream.getvalue()


@pytest.fixture
def span_exporter() -> Iterator[Any]:
    """Activate spans for traced methods and yield the in-memory exporter."""
    provider, exporter = _memory_provider()
    exporter.clear()
    previous = RUNTIME.tracer
    RUNTIME.tracer = provider.get_tracer("fantasy_observability.testing")
    try:
        yield exporter
    finally:
        RUNTIME.tracer = previous
        exporter.clear()


@pytest.fixture
def pipe_logs() -> Iterator[LogCapture]:
    """Capture every log line (DEBUG and up) in pipe format with the default caps."""
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(PipeFormatter(LineLimits()))
    handler.addFilter(ContextFilter())
    handler.addFilter(RedactionFilter())
    handler.setLevel(logging.DEBUG)
    root = logging.getLogger()
    previous_level = root.level
    root.addHandler(handler)
    root.setLevel(logging.DEBUG)
    try:
        yield LogCapture(stream)
    finally:
        root.removeHandler(handler)
        root.setLevel(previous_level)
