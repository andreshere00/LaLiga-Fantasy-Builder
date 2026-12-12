"""The ``traced`` decorator: one span and one completion line per call."""

from __future__ import annotations

import functools
import inspect
import logging
from collections.abc import AsyncGenerator, Callable, Generator, Mapping
from contextlib import nullcontext
from dataclasses import dataclass, field
from time import perf_counter
from typing import Any, overload

from fantasy_observability.context import CallFrame, enter_call, exit_call
from fantasy_observability.runtime import RUNTIME, truncate_right

SPEC_ATTRIBUTE = "__fantasy_trace_spec__"
NO_TRACE_ATTRIBUTE = "__fantasy_no_trace__"
SPAN_KINDS = ("internal", "server", "client", "producer", "consumer")
COMPLETED = "completed"
_NO_SCOPE = nullcontext()


class _AnnotationText:
    """Wraps an annotation string so ``inspect`` prints it without quotes."""

    __slots__ = ("text",)

    def __init__(self, text: str) -> None:
        self.text = text

    def __repr__(self) -> str:
        return self.text


def _annotation_text(annotation: Any) -> Any:
    """Return an annotation in its unquoted source form."""
    if annotation is inspect.Parameter.empty:
        return annotation
    if isinstance(annotation, str):
        return _AnnotationText(annotation)
    return _AnnotationText(inspect.formatannotation(annotation))


def describe_signature(func: Callable[..., Any], name: str) -> str:
    """Render ``name(params) -> return`` from source annotations, without evaluating them.

    Args:
        func: Callable to describe.
        name: Qualified name shown before the parameters.

    Returns:
        The signature text, or ``name(...)`` when it cannot be read.
    """
    try:
        import annotationlib

        signature = inspect.signature(func, annotation_format=annotationlib.Format.STRING)
    except TypeError, ValueError, NameError, ImportError:
        return f"{name}(...)"
    parameters = [
        parameter.replace(annotation=_annotation_text(parameter.annotation))
        for parameter in signature.parameters.values()
    ]
    rendered = signature.replace(
        parameters=parameters,
        return_annotation=_annotation_text(signature.return_annotation),
    )
    return f"{name}{rendered}"


@dataclass(slots=True)
class TraceSpec:
    """How a traced callable reports itself.

    Unset fields are filled from the owning ``Traced`` class when the class is created.

    Attributes:
        name: Span name and short method label, ``Class.method``.
        signature: Long method label with the signature.
        level: Completion line level; ``None`` until bound.
        kind: OpenTelemetry span kind name; ``None`` until bound.
        layer: ``layer`` span attribute; ``None`` until bound.
        logger_name: Logger that emits the completion line.
        filename: Source file of the callable, used as the line path.
        lineno: First source line of the callable.
        func_name: Bare function name.
        bound: Whether a ``Traced`` class already filled the defaults.
    """

    name: str
    signature: str
    level: int | None
    kind: str | None
    layer: str | None
    logger_name: str
    filename: str
    lineno: int
    func_name: str
    bound: bool = False
    frame: CallFrame = field(init=False)

    def __post_init__(self) -> None:
        self.frame = CallFrame(self.name, self.signature)

    def bind(self, *, owner: str | None, level: int, kind: str, layer: str) -> None:
        """Fill unset fields from the owning class defaults.

        Args:
            owner: Class name, used when the callable was not defined in a class body.
            level: Default completion level.
            kind: Default span kind.
            layer: Default layer attribute.
        """
        if self.bound:
            return
        if owner and "." not in self.name:
            self.name = f"{owner}.{self.name}"
            self.signature = f"{owner}.{self.signature}"
            self.frame = CallFrame(self.name, self.signature)
        self.level = level if self.level is None else self.level
        self.kind = kind if self.kind is None else self.kind
        self.layer = layer if self.layer is None else self.layer
        self.bound = True

    @property
    def completion_level(self) -> int:
        """Level of the completion line, INFO when never bound."""
        return logging.INFO if self.level is None else self.level


def _level_number(level: int | str | None) -> int | None:
    """Accept a level as a number or a name."""
    if level is None or isinstance(level, int):
        return level
    number = logging.getLevelName(level.upper())
    if not isinstance(number, int):
        raise ValueError(f"unknown log level {level!r}")  # noqa: TRY004 - bad value, not type
    return number


def _short_name(func: Callable[..., Any]) -> str:
    """Return ``Class.method`` for a method, the bare name for a function."""
    parts = [part for part in func.__qualname__.split(".") if part != "<locals>"]
    return ".".join(parts[-2:]) if len(parts) > 1 else parts[0]


def build_spec(
    func: Callable[..., Any],
    *,
    name: str | None = None,
    level: int | str | None = None,
    kind: str | None = None,
    layer: str | None = None,
) -> TraceSpec:
    """Build the trace spec of a callable.

    Args:
        func: Callable to describe.
        name: Span name override.
        level: Completion level override.
        kind: Span kind name override.
        layer: Layer attribute override.

    Returns:
        The spec.

    Raises:
        ValueError: If ``kind`` or ``level`` is unknown.
    """
    if kind is not None and kind not in SPAN_KINDS:
        raise ValueError(f"unknown span kind {kind!r}")
    span_name = name or _short_name(func)
    code = getattr(func, "__code__", None)
    return TraceSpec(
        name=span_name,
        signature=describe_signature(func, span_name),
        level=_level_number(level),
        kind=kind,
        layer=layer,
        logger_name=getattr(func, "__module__", None) or "fantasy_observability",
        filename=code.co_filename if code else "unknown",
        lineno=code.co_firstlineno if code else 0,
        func_name=func.__name__,
    )


def _span_kind(kind: str | None) -> Any:
    """Map a kind name to the OpenTelemetry enum."""
    from opentelemetry.trace import SpanKind

    return {
        "server": SpanKind.SERVER,
        "client": SpanKind.CLIENT,
        "producer": SpanKind.PRODUCER,
        "consumer": SpanKind.CONSUMER,
    }.get(kind or "internal", SpanKind.INTERNAL)


def _start_span(spec: TraceSpec) -> Any | None:
    """Start a span for ``spec`` when a tracer is active; never makes it current."""
    tracer = RUNTIME.tracer
    if tracer is None:
        return None
    attributes = {"code.function": truncate_right(spec.name, RUNTIME.attribute_limit)}
    if spec.layer:
        attributes["layer"] = spec.layer
    return tracer.start_span(
        spec.name,
        kind=_span_kind(spec.kind),
        attributes=attributes,
        record_exception=False,
        set_status_on_exception=False,
    )


def _use_span(span: Any) -> Any:
    """Make ``span`` current without ending it on exit."""
    from opentelemetry import trace

    return trace.use_span(
        span, end_on_exit=False, record_exception=False, set_status_on_exception=False
    )


def _mark_error(span: Any | None, exc: BaseException) -> None:
    """Record the exception type, never its message, and set status ERROR."""
    if span is None:
        return
    from opentelemetry.trace import Status, StatusCode

    span.set_attribute("error.type", type(exc).__name__)
    span.set_attribute("outcome", "error")
    span.set_status(Status(StatusCode.ERROR))


def _emit(spec: TraceSpec, level: int, message: str, latency_ms: float, outcome: str) -> None:
    """Log the completion line as if it came from the traced callable's source file."""
    logger = logging.getLogger(spec.logger_name)
    if not logger.isEnabledFor(level):
        return
    record = logger.makeRecord(
        logger.name,
        level,
        spec.filename,
        spec.lineno,
        message,
        None,
        None,
        func=spec.func_name,
        extra={"latency_ms": latency_ms, "outcome": outcome, "layer": spec.layer},
    )
    logger.handle(record)


def _complete(spec: TraceSpec, span: Any | None, started: float) -> None:
    """Log the success line and mark the span OK."""
    latency_ms = (perf_counter() - started) * 1000
    if span is not None:
        span.set_attribute("outcome", "ok")
    _emit(spec, spec.completion_level, COMPLETED, latency_ms, "ok")


def _fail(spec: TraceSpec, span: Any | None, started: float, exc: BaseException) -> None:
    """Log the failure line at ERROR without the exception message."""
    latency_ms = (perf_counter() - started) * 1000
    _mark_error(span, exc)
    _emit(spec, logging.ERROR, f"failed: {type(exc).__name__}", latency_ms, "error")


def _scope(span: Any | None) -> Any:
    """Return a context that makes ``span`` current, or a no-op without a span."""
    return _NO_SCOPE if span is None else _use_span(span)


def _wrap_function(func: Callable[..., Any], spec: TraceSpec) -> Callable[..., Any]:
    """Wrap a plain sync function."""

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        if not RUNTIME.trace_methods:
            return func(*args, **kwargs)
        span = _start_span(spec)
        token = enter_call(spec.frame)
        started = perf_counter()
        try:
            with _scope(span):
                try:
                    result = func(*args, **kwargs)
                except Exception as exc:
                    _fail(spec, span, started, exc)
                    raise
                _complete(spec, span, started)
                return result
        finally:
            exit_call(token)
            if span is not None:
                span.end()

    return wrapper


def _wrap_coroutine(func: Callable[..., Any], spec: TraceSpec) -> Callable[..., Any]:
    """Wrap an ``async def`` function."""

    @functools.wraps(func)
    async def wrapper(*args: Any, **kwargs: Any) -> Any:
        if not RUNTIME.trace_methods:
            return await func(*args, **kwargs)
        span = _start_span(spec)
        token = enter_call(spec.frame)
        started = perf_counter()
        try:
            with _scope(span):
                try:
                    result = await func(*args, **kwargs)
                except Exception as exc:
                    _fail(spec, span, started, exc)
                    raise
                _complete(spec, span, started)
                return result
        finally:
            exit_call(token)
            if span is not None:
                span.end()

    return wrapper


class _Step:
    """Runs one generator step inside the span and call context, then restores them."""

    __slots__ = ("scope", "span", "spec", "token")

    def __init__(self, spec: TraceSpec, span: Any | None) -> None:
        self.spec = spec
        self.span = span
        self.token: Any = None
        self.scope: Any = None

    def __enter__(self) -> None:
        self.token = enter_call(self.spec.frame)
        if self.span is not None:
            self.scope = _use_span(self.span)
            self.scope.__enter__()

    def __exit__(self, *exc_info: object) -> None:
        if self.scope is not None:
            self.scope.__exit__(None, None, None)
            self.scope = None
        exit_call(self.token)


def _wrap_generator(func: Callable[..., Any], spec: TraceSpec) -> Callable[..., Any]:
    """Wrap a generator function; the span lasts until the generator finishes."""

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> Generator[Any, Any, Any]:
        if not RUNTIME.trace_methods:
            return (yield from func(*args, **kwargs))
        span = _start_span(spec)
        step = _Step(spec, span)
        started = perf_counter()
        with step:
            generator = func(*args, **kwargs)
        to_send: Any = None
        to_throw: BaseException | None = None
        try:
            while True:
                with step:
                    try:
                        if to_throw is not None:
                            exc, to_throw = to_throw, None
                            item = generator.throw(exc)
                        else:
                            item = generator.send(to_send)
                    except StopIteration as stop:
                        _complete(spec, span, started)
                        return stop.value
                    except Exception as exc:
                        _fail(spec, span, started, exc)
                        raise
                try:
                    to_send = yield item
                except GeneratorExit:
                    with step:
                        generator.close()
                        _complete(spec, span, started)
                    raise
                except BaseException as exc:  # noqa: BLE001 - forwarded into the generator
                    to_throw = exc
        finally:
            if span is not None:
                span.end()

    return wrapper


def _wrap_async_generator(func: Callable[..., Any], spec: TraceSpec) -> Callable[..., Any]:
    """Wrap an async generator function; the span lasts until it finishes."""

    @functools.wraps(func)
    async def wrapper(*args: Any, **kwargs: Any) -> AsyncGenerator[Any, Any]:
        if not RUNTIME.trace_methods:
            async for item in func(*args, **kwargs):
                yield item
            return
        span = _start_span(spec)
        step = _Step(spec, span)
        started = perf_counter()
        with step:
            generator = func(*args, **kwargs)
        to_send: Any = None
        to_throw: BaseException | None = None
        try:
            while True:
                with step:
                    try:
                        if to_throw is not None:
                            exc, to_throw = to_throw, None
                            item = await generator.athrow(exc)
                        else:
                            item = await generator.asend(to_send)
                    except StopAsyncIteration:
                        _complete(spec, span, started)
                        return
                    except Exception as exc:
                        _fail(spec, span, started, exc)
                        raise
                try:
                    to_send = yield item
                except GeneratorExit:
                    with step:
                        await generator.aclose()
                        _complete(spec, span, started)
                    raise
                except BaseException as exc:  # noqa: BLE001 - forwarded into the generator
                    to_throw = exc
        finally:
            if span is not None:
                span.end()

    return wrapper


def annotate(attributes: Mapping[str, str | int | float | bool]) -> None:
    """Add attributes to the span of the running traced call.

    Use it for a few safe, low-cardinality facts such as an upstream host or status.
    Never pass arguments, bodies, URLs with ids or tokens. Strings are cut to
    ``OTEL_ATTRIBUTE_VALUE_LENGTH_LIMIT``. Without an active, recording span it does
    nothing.

    Args:
        attributes: Attribute names and values.
    """
    if RUNTIME.tracer is None:
        return
    from opentelemetry import trace

    span = trace.get_current_span()
    if not span.is_recording():
        return
    for key, value in attributes.items():
        if isinstance(value, str):
            value = truncate_right(value, RUNTIME.attribute_limit)
        span.set_attribute(key, value)


def is_traced(func: Any) -> bool:
    """Return whether ``func`` is already a traced wrapper."""
    return getattr(func, SPEC_ATTRIBUTE, None) is not None


def is_no_trace(func: Any) -> bool:
    """Return whether ``func`` opted out with :func:`no_trace`."""
    return bool(getattr(func, NO_TRACE_ATTRIBUTE, False))


def wrap(func: Callable[..., Any], spec: TraceSpec) -> Callable[..., Any]:
    """Wrap ``func`` according to its kind (sync, async, generator, async generator).

    Args:
        func: Plain function to wrap.
        spec: Its trace spec.

    Returns:
        The wrapper, carrying ``__wrapped__`` and the spec.
    """
    if inspect.isasyncgenfunction(func):
        wrapper = _wrap_async_generator(func, spec)
    elif inspect.iscoroutinefunction(func):
        wrapper = _wrap_coroutine(func, spec)
    elif inspect.isgeneratorfunction(func):
        wrapper = _wrap_generator(func, spec)
    else:
        wrapper = _wrap_function(func, spec)
    setattr(wrapper, SPEC_ATTRIBUTE, spec)
    return wrapper


@overload
def traced[F: Callable[..., Any]](func: F, /) -> F: ...


@overload
def traced[F: Callable[..., Any]](
    *,
    name: str | None = None,
    level: int | str | None = None,
    kind: str | None = None,
    layer: str | None = None,
) -> Callable[[F], F]: ...


def traced(
    func: Callable[..., Any] | None = None,
    /,
    *,
    name: str | None = None,
    level: int | str | None = None,
    kind: str | None = None,
    layer: str | None = None,
) -> Any:
    """Trace a function or method: one span and one completion line with the latency.

    Works on sync, async, generator and async-generator callables. On an exception the
    span records only the exception type and status ERROR, an ERROR line without the
    exception message is logged, and the same exception is re-raised. Arguments and return
    values are never recorded. ``inspect.signature`` and ``__wrapped__`` are preserved.

    Use it bare (``@traced``) or with options (``@traced(level="DEBUG")``). Inside a
    ``Traced`` class, unset options come from the class defaults.

    Args:
        func: Callable, when used without parentheses.
        name: Span name; defaults to ``Class.method``.
        level: Completion line level; defaults to the class default, else INFO.
        kind: Span kind (``internal``, ``client`` ...); defaults to the class default.
        layer: ``layer`` span attribute; defaults to the class default.

    Returns:
        The wrapper, or a decorator when called with options.
    """

    def decorate(target: Callable[..., Any]) -> Callable[..., Any]:
        if isinstance(target, staticmethod | classmethod):
            return type(target)(decorate(target.__func__))
        if is_traced(target):
            return target
        if is_no_trace(target):
            raise TypeError(f"{target.__qualname__} is marked no_trace and cannot be traced")
        return wrap(target, build_spec(target, name=name, level=level, kind=kind, layer=layer))

    if func is not None:
        return decorate(func)
    return decorate


def no_trace[F: Callable[..., Any]](func: F) -> F:
    """Mark a callable as never traced, even when a router or list would trace it.

    Args:
        func: Callable to exclude.

    Returns:
        The same callable.
    """
    target = func.__func__ if isinstance(func, staticmethod | classmethod) else func
    setattr(target, NO_TRACE_ATTRIBUTE, True)
    return func
