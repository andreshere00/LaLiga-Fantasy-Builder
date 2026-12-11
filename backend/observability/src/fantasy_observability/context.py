"""Context variables and the log filter that copies them onto records."""

from __future__ import annotations

import logging
from contextvars import ContextVar, Token
from dataclasses import dataclass

from fantasy_observability.runtime import RUNTIME


@dataclass(frozen=True, slots=True)
class CallFrame:
    """The traced callable that is currently running.

    Attributes:
        name: ``Class.method`` or ``function``.
        signature: ``Class.method(self, a: int) -> str``.
    """

    name: str
    signature: str

    @property
    def label(self) -> str:
        """Method field text, depending on ``TRACE_SIGNATURES``."""
        return self.signature if RUNTIME.trace_signatures else self.name


_current_call: ContextVar[CallFrame | None] = ContextVar("fantasy_current_call", default=None)
_request_id: ContextVar[str | None] = ContextVar("fantasy_request_id", default=None)


def current_call() -> CallFrame | None:
    """Return the traced callable running in this context, if any."""
    return _current_call.get()


def enter_call(frame: CallFrame) -> Token[CallFrame | None]:
    """Mark ``frame`` as the running traced callable."""
    return _current_call.set(frame)


def exit_call(token: Token[CallFrame | None]) -> None:
    """Restore the traced callable that ran before ``enter_call``."""
    _current_call.reset(token)


def current_request_id() -> str | None:
    """Return the request id bound to this context, if any."""
    return _request_id.get()


def bind_request_id(request_id: str | None) -> Token[str | None]:
    """Bind a request id to this context.

    Args:
        request_id: Request id, or ``None`` to clear it.

    Returns:
        Token for :func:`reset_request_id`.
    """
    return _request_id.set(request_id)


def reset_request_id(token: Token[str | None]) -> None:
    """Restore the request id bound before :func:`bind_request_id`."""
    _request_id.reset(token)


def current_trace_ids() -> tuple[str | None, str | None]:
    """Return the hex trace and span ids of the active span.

    Returns:
        ``(trace_id, span_id)``, both ``None`` without a valid span.
    """
    try:
        from opentelemetry import trace
    except ImportError:  # pragma: no cover - opentelemetry-api is a dependency
        return None, None
    context = trace.get_current_span().get_span_context()
    if not context.is_valid:
        return None, None
    return format(context.trace_id, "032x"), format(context.span_id, "016x")


class ContextFilter(logging.Filter):
    """Copy the traced callable, trace ids and request id onto every record.

    A plain ``logger.info()`` inside a traced method then shows the enclosing method.
    Values already set through ``extra`` win.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        """Enrich the record; never drops it.

        Args:
            record: Log record.

        Returns:
            Always ``True``.
        """
        if getattr(record, "method_or_function", None) is None:
            frame = _current_call.get()
            record.method_or_function = frame.label if frame else record.funcName
        if getattr(record, "trace_id", None) is None:
            trace_id, span_id = current_trace_ids()
            record.trace_id = trace_id
            record.span_id = span_id
        if getattr(record, "request_id", None) is None:
            record.request_id = _request_id.get()
        return True
