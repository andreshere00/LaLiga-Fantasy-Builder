# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import logging
from abc import abstractmethod
from typing import Any

import pytest
from opentelemetry.trace import SpanKind

from fantasy_observability.meta import (
    Traced,
    TracedClient,
    TracedRepository,
    TracedService,
    TracedWorker,
    traced_methods,
)
from fantasy_observability.testing import LogCapture
from fantasy_observability.tracing import is_traced, no_trace, traced


def _original(name: str) -> Any:
    def method(self: Any) -> str:
        return name

    method.__name__ = method.__qualname__ = name
    return method


class Weather(TracedClient):
    __traced__ = ("forecast", "build", "named")

    def forecast(self, lat: float) -> dict[str, float]:
        return {"lat": lat}

    @staticmethod
    def build(value: int) -> int:
        return value * 2

    @classmethod
    def named(cls) -> str:
        return cls.__name__

    def mapper(self) -> str:
        return "untouched"

    @traced(level="WARNING")
    def loud(self) -> str:
        return "loud"


# ---- Happy path ---- #


def test_traced_meta_listed_methods_are_wrapped() -> None:
    # Arrange / Act / Assert
    assert traced_methods(Weather) == {"forecast", "build", "named", "loud"}
    assert Weather().forecast(1.0) == {"lat": 1.0}
    assert Weather.build(2) == 4
    assert Weather.named() == "Weather"


def test_traced_meta_unmarked_method_is_original() -> None:
    # Arrange
    original = _original("plain")

    class Svc(TracedService):
        plain = original

    # Act / Assert
    assert Svc.plain is original
    assert Svc.__dict__["plain"] is original
    assert not is_traced(Weather.mapper)


def test_traced_meta_client_defaults_info_and_client_kind(
    pipe_logs: LogCapture, span_exporter: Any
) -> None:
    # Arrange / Act
    Weather().forecast(2.0)

    # Assert
    line = pipe_logs.lines[-1].split(" | ")
    assert line[3] == "Weather.forecast(self, lat: float) -> dict[str, float]"
    assert line[4] == "INFO"
    span = span_exporter.get_finished_spans()[0]
    assert span.name == "Weather.forecast"
    assert span.kind is SpanKind.CLIENT
    assert span.attributes["layer"] == "client"


def test_traced_meta_explicit_level_wins_over_class_default(pipe_logs: LogCapture) -> None:
    # Arrange / Act
    Weather().loud()

    # Assert
    assert pipe_logs.lines[-1].split(" | ")[4] == "WARNING"


@pytest.mark.parametrize(
    ("base", "level", "layer"),
    [
        (TracedService, "DEBUG", "service"),
        (TracedRepository, "DEBUG", "repository"),
        (TracedWorker, "INFO", "worker"),
        (Traced, "DEBUG", "app"),
    ],
)
def test_traced_meta_base_defaults_apply(
    base: type, level: str, layer: str, pipe_logs: LogCapture, span_exporter: Any
) -> None:
    # Arrange
    class Thing(base):  # type: ignore[valid-type,misc]
        __traced__ = ("run",)

        def run(self) -> int:
            return 1

    # Act
    Thing().run()

    # Assert
    assert pipe_logs.lines[-1].split(" | ")[4] == level
    assert span_exporter.get_finished_spans()[0].attributes["layer"] == layer


def test_traced_meta_inherited_method_listed_in_subclass_is_wrapped() -> None:
    # Arrange
    class Base(TracedService):
        def run(self) -> str:
            return "base"

    class Child(Base):
        __traced__ = ("run",)

    # Act / Assert
    assert not is_traced(Base.run)
    assert is_traced(Child.run)
    assert Child().run() == "base"


def test_traced_meta_abstract_method_stays_abstract() -> None:
    # Arrange
    class Port(TracedRepository):
        __traced__ = ("save",)

        @abstractmethod
        def save(self) -> None: ...

    # Act / Assert
    with pytest.raises(TypeError):
        Port()  # type: ignore[abstract]


def test_traced_meta_inherited_wrapped_method_is_not_rewrapped() -> None:
    # Arrange
    class Child(Weather):
        __traced__ = ("forecast",)

    # Act / Assert
    assert Child.__dict__.get("forecast") is None
    assert Child.forecast is Weather.forecast


def test_traced_meta_decorated_method_outside_traced_class_uses_info() -> None:
    # Arrange
    class Plain:
        @traced
        def run(self) -> None:
            return None

    # Act
    spec = Plain.run.__fantasy_trace_spec__  # type: ignore[attr-defined]

    # Assert
    assert spec.completion_level == logging.INFO
    assert spec.name == "Plain.run"


# ---- Error paths ---- #


def test_traced_meta_unknown_name_fails_at_class_creation() -> None:
    # Arrange / Act / Assert
    with pytest.raises(TypeError, match="unknown method 'missing'"):

        class Bad(TracedService):
            __traced__ = ("missing",)


def test_traced_meta_string_instead_of_tuple_fails() -> None:
    # Arrange / Act / Assert
    with pytest.raises(TypeError, match="tuple of method names"):

        class Bad(TracedService):
            __traced__ = "run"  # type: ignore[assignment]

            def run(self) -> None:
                return None


def test_traced_meta_non_method_name_fails() -> None:
    # Arrange / Act / Assert
    with pytest.raises(TypeError, match="not a method"):

        class Bad(TracedService):
            __traced__ = ("value",)
            value = 3


def test_traced_meta_no_trace_name_fails() -> None:
    # Arrange / Act / Assert
    with pytest.raises(TypeError, match="no_trace"):

        class Bad(TracedService):
            __traced__ = ("health",)

            @no_trace
            def health(self) -> None:
                return None
