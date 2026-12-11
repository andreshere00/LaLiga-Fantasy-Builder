# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import inspect
import logging
from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from opentelemetry.trace import SpanKind, StatusCode

from fantasy_observability.http import http_event_hooks, url_template
from fantasy_observability.runtime import RUNTIME
from fantasy_observability.testing import LogCapture
from fantasy_observability.tracing import (
    annotate,
    build_spec,
    describe_signature,
    is_traced,
    no_trace,
    traced,
)

_logger = logging.getLogger(__name__)


class Boom(RuntimeError):
    """Error whose message must never be logged."""


@traced
def add(a: int, b: int = 2) -> int:
    _logger.info("adding")
    return a + b


@traced(level="DEBUG", kind="client", layer="client", name="Custom.span")
async def fetch(url: str) -> str:
    return url.upper()


@traced
def explode(secret: str) -> None:
    raise Boom(f"Bearer {secret}")


@traced
async def explode_async() -> None:
    raise Boom("hidden message")


@traced
def numbers(limit: int) -> Iterator[int]:
    _logger.info("generating")
    total = yield from range(limit)
    return total


@traced
def echo() -> Iterator[Any]:
    received = None
    while True:
        try:
            received = yield received
        except KeyError:
            received = "recovered"


@traced
def broken_generator() -> Iterator[int]:
    yield 1
    raise Boom("generator secret")


@traced
async def letters(limit: int) -> AsyncIterator[str]:
    for index in range(limit):
        yield chr(ord("a") + index)


@traced
async def async_echo() -> AsyncIterator[Any]:
    received = None
    while True:
        try:
            received = yield received
        except KeyError:
            received = "recovered"


@traced
async def broken_async_generator() -> AsyncIterator[int]:
    yield 1
    raise Boom("async generator secret")


# ---- Happy path ---- #


def test_traced_sync_call_logs_one_completion_line(pipe_logs: LogCapture) -> None:
    # Arrange / Act
    result = add(1)

    # Assert
    completion = [line for line in pipe_logs.lines if "| completed |" in line]
    assert result == 3
    assert len(completion) == 1
    fields = completion[0].split(" | ")
    assert fields[2].endswith("test_tracing.py")
    assert fields[3] == "add(a: int, b: int = 2) -> int"
    assert fields[4] == "INFO"
    assert fields[6].endswith(" ms")
    assert float(fields[6].removesuffix(" ms")) >= 0


def test_traced_plain_logger_inside_shows_enclosing_method(pipe_logs: LogCapture) -> None:
    # Arrange / Act
    add(1)

    # Assert
    inner = next(line for line in pipe_logs.lines if "| adding |" in line)
    assert inner.split(" | ")[3] == "add(a: int, b: int = 2) -> int"
    assert inner.endswith("| -")


def test_traced_logger_outside_falls_back_to_function_name(pipe_logs: LogCapture) -> None:
    # Arrange / Act
    _logger.info("outside")

    # Assert
    line = next(line for line in pipe_logs.lines if "| outside |" in line)
    assert line.split(" | ")[3] == "test_traced_logger_outside_falls_back_to_function_name"


def test_traced_keeps_signature_and_wrapped() -> None:
    # Arrange / Act / Assert
    assert list(inspect.signature(add).parameters) == ["a", "b"]
    assert add.__wrapped__.__name__ == "add"  # type: ignore[attr-defined]
    assert is_traced(add)
    assert inspect.iscoroutinefunction(fetch)
    assert inspect.isgeneratorfunction(numbers)
    assert inspect.isasyncgenfunction(letters)


async def test_traced_async_call_uses_options(pipe_logs: LogCapture, span_exporter: Any) -> None:
    # Arrange / Act
    result = await fetch("x")

    # Assert
    spans = span_exporter.get_finished_spans()
    assert result == "X"
    assert [span.name for span in spans] == ["Custom.span"]
    assert spans[0].kind is SpanKind.CLIENT
    assert spans[0].attributes["layer"] == "client"
    assert spans[0].attributes["outcome"] == "ok"
    assert pipe_logs.at("DEBUG")[-1].split(" | ")[3].startswith("Custom.span(url: str)")


def test_traced_span_and_line_share_trace_ids(span_exporter: Any) -> None:
    # Arrange
    seen: list[str | None] = []

    class Capture(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            seen.append(getattr(record, "trace_id", None))

    from fantasy_observability.context import ContextFilter

    handler = Capture()
    handler.addFilter(ContextFilter())
    logging.getLogger().addHandler(handler)
    logging.getLogger().setLevel(logging.INFO)

    # Act
    try:
        add(1)
    finally:
        logging.getLogger().removeHandler(handler)

    # Assert
    span = span_exporter.get_finished_spans()[0]
    assert set(seen) == {format(span.context.trace_id, "032x")}


def test_traced_generator_spans_whole_iteration(pipe_logs: LogCapture, span_exporter: Any) -> None:
    # Arrange / Act
    values = list(numbers(3))

    # Assert
    assert values == [0, 1, 2]
    assert len(span_exporter.get_finished_spans()) == 1
    assert len([line for line in pipe_logs.lines if "| completed |" in line]) == 1
    inner = next(line for line in pipe_logs.lines if "| generating |" in line)
    assert inner.split(" | ")[3].startswith("numbers(")


def test_traced_generator_return_value_is_kept() -> None:
    # Arrange
    @traced
    def gives() -> Iterator[int]:
        yield 1
        return 42

    # Act
    def consume() -> Iterator[int]:
        result = yield from gives()
        yield result

    # Assert
    assert list(consume()) == [1, 42]


def test_traced_generator_send_and_throw_are_forwarded() -> None:
    # Arrange
    generator = echo()
    next(generator)

    # Act
    sent = generator.send("hello")
    thrown = generator.throw(KeyError("k"))
    generator.close()

    # Assert
    assert sent == "hello"
    assert thrown == "recovered"


def test_traced_generator_early_close_logs_completion(
    pipe_logs: LogCapture, span_exporter: Any
) -> None:
    # Arrange
    generator = numbers(10)
    next(generator)

    # Act
    generator.close()

    # Assert
    assert len(span_exporter.get_finished_spans()) == 1
    assert len([line for line in pipe_logs.lines if "| completed |" in line]) == 1


async def test_traced_async_generator_spans_whole_iteration(
    pipe_logs: LogCapture, span_exporter: Any
) -> None:
    # Arrange / Act
    values = [item async for item in letters(3)]

    # Assert
    assert values == ["a", "b", "c"]
    assert len(span_exporter.get_finished_spans()) == 1
    assert len([line for line in pipe_logs.lines if "| completed |" in line]) == 1


async def test_traced_async_generator_send_throw_and_close() -> None:
    # Arrange
    generator = async_echo()
    await generator.asend(None)

    # Act
    sent = await generator.asend("hello")
    thrown = await generator.athrow(KeyError("k"))
    await generator.aclose()

    # Assert
    assert sent == "hello"
    assert thrown == "recovered"


def test_traced_disabled_runtime_is_pass_through(pipe_logs: LogCapture) -> None:
    # Arrange
    RUNTIME.trace_methods = False

    # Act
    result = add(1)
    values = list(numbers(2))

    # Assert
    assert (result, values) == (3, [0, 1])
    assert not [line for line in pipe_logs.lines if "| completed |" in line]


async def test_traced_disabled_runtime_async_is_pass_through(pipe_logs: LogCapture) -> None:
    # Arrange
    RUNTIME.trace_methods = False

    # Act
    result = await fetch("y")
    values = [item async for item in letters(2)]

    # Assert
    assert (result, values) == ("Y", ["a", "b"])
    assert not [line for line in pipe_logs.lines if "| completed |" in line]


def test_traced_signatures_off_uses_short_name(pipe_logs: LogCapture) -> None:
    # Arrange
    RUNTIME.trace_signatures = False

    # Act
    add(1)

    # Assert
    assert pipe_logs.lines[-1].split(" | ")[3] == "add"


def test_traced_completion_below_level_is_not_logged(pipe_logs: LogCapture) -> None:
    # Arrange
    logging.getLogger(__name__).setLevel(logging.WARNING)

    # Act
    try:
        add(1)
    finally:
        logging.getLogger(__name__).setLevel(logging.NOTSET)

    # Assert
    assert not pipe_logs.lines


async def test_annotate_inside_traced_call_sets_capped_attributes(span_exporter: Any) -> None:
    # Arrange
    @traced(kind="client", layer="client")
    async def fetch() -> None:
        annotate({"server.address": "h" * 500, "http.response.status_code": 200})

    # Act
    await fetch()

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["http.response.status_code"] == 200
    assert len(span.attributes["server.address"]) == RUNTIME.attribute_limit


# ---- Error paths ---- #


def test_traced_exception_propagates_unchanged(pipe_logs: LogCapture, span_exporter: Any) -> None:
    # Arrange / Act
    with pytest.raises(Boom) as raised:
        explode("tok-123")

    # Assert
    assert str(raised.value) == "Bearer tok-123"
    error_lines = pipe_logs.at("ERROR")
    assert len(error_lines) == 1
    assert "failed: Boom" in error_lines[0]
    assert "tok-123" not in pipe_logs.text
    span = span_exporter.get_finished_spans()[0]
    assert span.status.status_code is StatusCode.ERROR
    assert span.attributes["error.type"] == "Boom"
    assert not span.events
    assert "tok-123" not in str(span.to_json())


async def test_traced_async_exception_propagates_unchanged(
    pipe_logs: LogCapture, span_exporter: Any
) -> None:
    # Arrange / Act
    with pytest.raises(Boom, match="hidden message"):
        await explode_async()

    # Assert
    assert "hidden message" not in pipe_logs.text
    assert span_exporter.get_finished_spans()[0].status.status_code is StatusCode.ERROR


def test_traced_generator_exception_propagates(pipe_logs: LogCapture) -> None:
    # Arrange
    generator = broken_generator()

    # Act
    first = next(generator)
    with pytest.raises(Boom):
        next(generator)

    # Assert
    assert first == 1
    assert "failed: Boom" in pipe_logs.at("ERROR")[0]
    assert "generator secret" not in pipe_logs.text


async def test_traced_async_generator_exception_propagates(pipe_logs: LogCapture) -> None:
    # Arrange
    generator = broken_async_generator()

    # Act
    first = await generator.asend(None)
    with pytest.raises(Boom):
        await generator.asend(None)

    # Assert
    assert first == 1
    assert "async generator secret" not in pipe_logs.text


def test_traced_invoked_exactly_once_when_raising() -> None:
    # Arrange
    calls: list[int] = []

    @traced
    def write() -> None:
        calls.append(1)
        raise Boom("x")

    # Act
    with pytest.raises(Boom):
        write()

    # Assert
    assert calls == [1]


def test_traced_unknown_kind_raises() -> None:
    # Arrange / Act / Assert
    with pytest.raises(ValueError, match="span kind"):
        traced(kind="sideways")(lambda: None)


def test_traced_unknown_level_raises() -> None:
    # Arrange / Act / Assert
    with pytest.raises(ValueError, match="log level"):
        traced(level="LOUD")(lambda: None)


def test_traced_no_trace_function_raises() -> None:
    # Arrange
    @no_trace
    def health() -> None:
        return None

    # Act / Assert
    with pytest.raises(TypeError, match="no_trace"):
        traced(health)


# ---- Edge cases ---- #


def test_traced_twice_does_not_double_wrap() -> None:
    # Arrange / Act
    again = traced(add)

    # Assert
    assert again is add


def test_traced_static_and_class_method_descriptors_are_wrapped() -> None:
    # Arrange
    class Plain:
        @traced
        @staticmethod
        def s() -> int:
            return 1

        @traced
        @classmethod
        def c(cls) -> str:
            return cls.__name__

    # Act / Assert
    assert Plain.s() == 1
    assert Plain.c() == "Plain"
    assert is_traced(Plain.__dict__["s"].__func__)


def test_no_trace_marks_descriptor_function() -> None:
    # Arrange
    @no_trace
    @staticmethod
    def helper() -> None:
        return None

    # Act / Assert
    assert helper.__func__.__fantasy_no_trace__ is True  # type: ignore[attr-defined]


def test_describe_signature_unreadable_falls_back() -> None:
    # Arrange / Act / Assert
    assert describe_signature(print, "print").startswith("print(")
    assert describe_signature(object(), "thing") == "thing(...)"  # type: ignore[arg-type]


def test_describe_signature_evaluated_annotations_are_unquoted() -> None:
    # Arrange
    def typed(value: dict[str, int], other: list[str] | None = None) -> None:
        return None

    # Act / Assert
    assert describe_signature(typed, "typed") == (
        "typed(value: dict[str, int], other: list[str] | None = None) -> None"
    )


def test_build_spec_nested_function_drops_locals() -> None:
    # Arrange
    def outer() -> Any:
        def inner() -> None:
            return None

        return inner

    # Act
    spec = build_spec(outer())

    # Assert
    assert spec.name == "outer.inner"
    assert spec.completion_level == logging.INFO


def test_annotate_without_tracer_or_span_is_a_no_op(span_exporter: Any) -> None:
    # Arrange / Act
    annotate({"server.address": "outside"})
    previous = RUNTIME.tracer
    RUNTIME.tracer = None
    try:
        annotate({"server.address": "no tracer"})
    finally:
        RUNTIME.tracer = previous

    # Assert
    assert span_exporter.get_finished_spans() == ()


def test_url_template_hides_ids_and_keeps_versions() -> None:
    # Arrange / Act
    template = url_template("/api/v4/leagues/123/teams/a1b2/lineup")

    # Assert
    assert template == "/api/v4/leagues/{id}/teams/{id}/lineup"
    assert url_template("") == "/"


async def test_http_event_hooks_annotate_the_traced_span(span_exporter: Any) -> None:
    # Arrange
    import httpx

    transport = httpx.MockTransport(lambda request: httpx.Response(204))

    @traced(level="INFO")
    async def call() -> None:
        async with httpx.AsyncClient(transport=transport, event_hooks=http_event_hooks()) as http:
            await http.get(
                "https://fantasy.test/api/v4/leagues/77?x=secret",
                headers={"Authorization": "Bearer hidden-token"},
            )

    # Act
    await call()

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["server.address"] == "fantasy.test"
    assert span.attributes["http.request.method"] == "GET"
    assert span.attributes["url.template"] == "/api/v4/leagues/{id}"
    assert span.attributes["http.response.status_code"] == 204
    assert "hidden-token" not in str(dict(span.attributes))
    assert "secret" not in str(dict(span.attributes))


def test_package_light_import_skips_settings_and_opentelemetry() -> None:
    # Arrange
    import subprocess
    import sys

    script = (
        "import sys; from fantasy_observability import Traced, traced; "
        "heavy = [m for m in sys.modules if m.startswith(('opentelemetry', 'pydantic_settings'))]; "
        "print(len(heavy), 'fantasy_observability.settings' in sys.modules)"
    )

    # Act
    output = subprocess.run(
        [sys.executable, "-c", script], check=True, capture_output=True, text=True
    ).stdout

    # Assert
    assert output.split() == ["0", "False"]


def test_package_unknown_attribute_raises() -> None:
    # Arrange
    import fantasy_observability

    # Act / Assert
    with pytest.raises(AttributeError):
        _ = fantasy_observability.not_exported
    assert "traced" in dir(fantasy_observability)
