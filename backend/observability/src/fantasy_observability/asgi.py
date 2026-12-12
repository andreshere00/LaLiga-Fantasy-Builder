"""Pure-ASGI request context middleware, outbound headers and a traced FastAPI router."""

from __future__ import annotations

import logging
import re
import uuid
from collections.abc import Awaitable, Callable, Iterable, MutableMapping
from time import perf_counter
from typing import Any

from fantasy_observability.bootstrap import HEALTH_PATHS
from fantasy_observability.context import bind_request_id, current_request_id, reset_request_id
from fantasy_observability.tracing import is_no_trace, is_traced, traced

REQUEST_ID_HEADER = "X-Request-Id"
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
_ACCESS_LOGGER = logging.getLogger("fantasy_observability.access")

Scope = MutableMapping[str, Any]
Message = MutableMapping[str, Any]
Receive = Callable[[], Awaitable[Message]]
Send = Callable[[Message], Awaitable[None]]
ASGIApp = Callable[[Scope, Receive, Send], Awaitable[None]]


def accept_request_id(value: str | None) -> str:
    """Keep a well-formed incoming request id or mint a new one.

    Args:
        value: Incoming ``X-Request-Id`` header value.

    Returns:
        A safe request id (at most 128 characters of ``[A-Za-z0-9._:-]``).
    """
    if value and _REQUEST_ID_RE.match(value):
        return value
    return uuid.uuid4().hex


def _header(scope: Scope, name: bytes) -> str | None:
    """Return one request header as text."""
    for key, value in scope.get("headers") or ():
        if key.lower() == name:
            return value.decode("latin-1")
    return None


def _route_template(scope: Scope) -> str:
    """Return the matched route template, or the raw path before routing."""
    route = scope.get("route")
    template = getattr(route, "path", None)
    return template if isinstance(template, str) else scope.get("path", "")


def _join_caller_trace(scope: Scope) -> object | None:
    """Make the caller's W3C trace context current, so traced routes join its trace."""
    traceparent = _header(scope, b"traceparent")
    if not traceparent:
        return None
    from opentelemetry import context, propagate

    carrier = {"traceparent": traceparent}
    tracestate = _header(scope, b"tracestate")
    if tracestate:
        carrier["tracestate"] = tracestate
    return context.attach(propagate.extract(carrier))


def _leave_caller_trace(token: object) -> None:
    """Restore the context that was current before :func:`_join_caller_trace`."""
    from opentelemetry import context

    context.detach(token)  # type: ignore[arg-type]


class RequestContextMiddleware:
    """Bind a request id, echo it, and log one access line with the latency.

    An incoming ``X-Request-Id`` is kept when well formed. The access line carries the
    method, the route template and the status, never headers, query strings or bodies.
    Paths in ``skip_paths`` get a request id but no access line.
    """

    def __init__(
        self,
        app: ASGIApp,
        *,
        skip_paths: Iterable[str] = HEALTH_PATHS,
        access_log: bool = True,
    ) -> None:
        """Create the middleware.

        Args:
            app: Downstream ASGI application.
            skip_paths: Paths without an access line.
            access_log: Whether to log access lines at all.
        """
        self.app = app
        self.skip_paths = frozenset(skip_paths)
        self.access_log = access_log

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handle one ASGI call.

        Args:
            scope: ASGI scope.
            receive: ASGI receive callable.
            send: ASGI send callable.
        """
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = accept_request_id(_header(scope, b"x-request-id"))
        token = bind_request_id(request_id)
        caller_trace = _join_caller_trace(scope)
        status = 500
        started = perf_counter()

        async def send_with_request_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = int(message["status"])
                headers = [
                    (key, value)
                    for key, value in message.get("headers") or ()
                    if key.lower() != b"x-request-id"
                ]
                headers.append((b"x-request-id", request_id.encode("latin-1")))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_request_id)
        finally:
            if self.access_log and scope.get("path") not in self.skip_paths:
                self._log_access(scope, status, (perf_counter() - started) * 1000)
            reset_request_id(token)
            if caller_trace is not None:
                _leave_caller_trace(caller_trace)

    @staticmethod
    def _log_access(scope: Scope, status: int, latency_ms: float) -> None:
        """Log the access line for one request."""
        method = scope.get("method", "-")
        route = _route_template(scope)
        level = logging.ERROR if status >= 500 else logging.INFO
        _ACCESS_LOGGER.log(
            level,
            "%s %s %s",
            method,
            route,
            status,
            extra={
                "method_or_function": f"{method} {route}",
                "latency_ms": latency_ms,
                "http_method": method,
                "http_route": route,
                "http_status": status,
                "layer": "access",
            },
        )


def outbound_headers() -> dict[str, str]:
    """Headers that carry the request id and trace context to another service.

    Returns:
        ``X-Request-Id`` when a request id is bound, plus W3C ``traceparent`` and
        ``tracestate`` when a span is active.
    """
    headers: dict[str, str] = {}
    request_id = current_request_id()
    if request_id:
        headers[REQUEST_ID_HEADER] = request_id
    try:
        from opentelemetry.propagate import inject
    except ImportError:  # pragma: no cover - opentelemetry-api is a dependency
        return headers
    inject(headers)
    return headers


try:
    from fastapi import APIRouter
except ImportError:  # pragma: no cover - FastAPI is an optional extra
    APIRouter = None  # type: ignore[assignment,misc]


if APIRouter is not None:

    class TracedAPIRouter(APIRouter):  # type: ignore[valid-type,misc]
        """``APIRouter`` that traces every route endpoint at INFO.

        Endpoints keep their signature (``__wrapped__``), so dependency injection and
        OpenAPI generation are unchanged. Endpoints marked ``no_trace`` and health paths
        are left as they are.
        """

        def add_api_route(
            self,
            path: str,
            endpoint: Callable[..., Any],
            **kwargs: Any,
        ) -> None:
            """Register a route, tracing its endpoint first.

            Args:
                path: Route path.
                endpoint: Route handler.
                **kwargs: Forwarded to ``APIRouter.add_api_route``.
            """
            if (
                path not in HEALTH_PATHS
                and not is_no_trace(endpoint)
                and not is_traced(endpoint)
                and callable(endpoint)
                and hasattr(endpoint, "__code__")
            ):
                endpoint = traced(endpoint, level=logging.INFO, layer="route")
            super().add_api_route(path, endpoint, **kwargs)
