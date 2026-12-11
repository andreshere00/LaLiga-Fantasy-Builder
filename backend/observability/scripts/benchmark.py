"""Measure the per-call overhead of a traced method with export off.

Run with: uv run python scripts/benchmark.py
"""

from __future__ import annotations

import io
import logging
import timeit

from fantasy_observability import ObservabilitySettings, TracedService, configure_observability

CALLS = 200_000


class Plain:
    def run(self, value: int) -> int:
        return value + 1


class Quiet(TracedService):
    """Completion line at DEBUG, below the INFO root level: no line is written."""

    __traced__ = ("run",)

    def run(self, value: int) -> int:
        return value + 1


class Loud(TracedService):
    """Completion line at INFO: one formatted line per call."""

    __trace_level__ = logging.INFO
    __traced__ = ("run",)

    def run(self, value: int) -> int:
        return value + 1


def _per_call_us(target: object) -> float:
    """Best of five runs, in microseconds per call."""
    run = target.run  # type: ignore[attr-defined]
    best = min(timeit.repeat(lambda: run(1), number=CALLS, repeat=5))
    return best / CALLS * 1_000_000


def main() -> None:
    """Print the overhead table."""
    configure_observability("benchmark", ObservabilitySettings(), stream=io.StringIO())
    plain = _per_call_us(Plain())
    quiet = _per_call_us(Quiet())
    loud = _per_call_us(Loud())
    print(f"plain method              {plain:6.2f} us/call")
    print(f"traced, line filtered out {quiet:6.2f} us/call (+{quiet - plain:.2f})")
    print(f"traced, line written      {loud:6.2f} us/call (+{loud - plain:.2f})")


if __name__ == "__main__":
    main()
