# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import inspect
from typing import Annotated, Any

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from opentelemetry import trace

from fantasy_observability.asgi import (
    RequestContextMiddleware,
    TracedAPIRouter,
    accept_request_id,
    outbound_headers,
)
from fantasy_observability.context import bind_request_id, current_request_id, reset_request_id
from fantasy_observability.testing import LogCapture
from fantasy_observability.tracing import is_traced, no_trace, traced

seen_request_ids: list[str | None] = []


def _dependency() -> str:
    return "dep"


router = TracedAPIRouter()


@router.get("/items/{item_id}")
async def read_item(item_id: int, dep: Annotated[str, Depends(_dependency)]) -> dict[str, Any]:
    seen_request_ids.append(current_request_id())
    return {"id": item_id, "dep": dep}


@router.get("/sync")
def read_sync() -> dict[str, str]:
    return {"ok": "yes"}


@router.get("/health")
@router.get("/health/live")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/skip")
@no_trace
def skipped() -> dict[str, str]:
    return {"ok": "no"}


@router.get("/boom")
def boom() -> None:
    raise RuntimeError("server secret")


def _client() -> TestClient:
    app = FastAPI()
    app.include_router(router)
    app.add_middleware(RequestContextMiddleware)
    return TestClient(app, raise_server_exceptions=False)


def _endpoint(path: str) -> Any:
    return next(route.endpoint for route in router.routes if route.path == path)  # type: ignore[attr-defined]


# ---- Happy path ---- #


def test_traced_router_route_keeps_dependency_injection(pipe_logs: LogCapture) -> None:
    # Arrange
    client = _client()

    # Act
    response = client.get("/items/7")

    # Assert
    assert response.json() == {"id": 7, "dep": "dep"}
    completion = [line for line in pipe_logs.lines if "| completed |" in line]
    assert len(completion) == 1
    assert completion[0].split(" | ")[3].startswith("read_item(item_id: int")


def test_traced_router_wraps_routes_but_not_health_or_no_trace() -> None:
    # Arrange / Act / Assert
    assert is_traced(_endpoint("/items/{item_id}"))
    assert is_traced(_endpoint("/sync"))
    assert not is_traced(_endpoint("/health"))
    assert not is_traced(_endpoint("/skip"))
    assert "item_id" in inspect.signature(_endpoint("/items/{item_id}")).parameters


def test_traced_router_openapi_matches_untraced_router() -> None:
    # Arrange
    from fastapi import APIRouter

    plain = APIRouter()
    plain.get("/items/{item_id}")(read_item)
    traced_app, plain_app = FastAPI(), FastAPI()
    traced_router = TracedAPIRouter()
    traced_router.get("/items/{item_id}")(read_item)
    traced_app.include_router(traced_router)
    plain_app.include_router(plain)

    # Act / Assert
    assert traced_app.openapi()["paths"] == plain_app.openapi()["paths"]


def test_traced_router_already_traced_endpoint_is_kept() -> None:
    # Arrange
    local = TracedAPIRouter()

    @traced
    def handler() -> None:
        return None

    # Act
    local.add_api_route("/x", handler)

    # Assert
    assert local.routes[0].endpoint is handler  # type: ignore[attr-defined]


def test_middleware_echoes_incoming_request_id(pipe_logs: LogCapture) -> None:
    # Arrange
    client = _client()
    seen_request_ids.clear()

    # Act
    response = client.get("/items/1", headers={"X-Request-Id": "abc-123"})

    # Assert
    assert response.headers["x-request-id"] == "abc-123"
    assert seen_request_ids == ["abc-123"]
    access = [line for line in pipe_logs.lines if "fantasy_observability.asgi.py" in line]
    assert len(access) == 1
    fields = access[0].split(" | ")
    assert fields[3] == "GET /items/{item_id}"
    assert fields[5] == "GET /items/{item_id} 200"
    assert fields[6].endswith(" ms")


def test_middleware_mints_request_id_when_missing() -> None:
    # Arrange
    client = _client()

    # Act
    response = client.get("/sync")

    # Assert
    assert len(response.headers["x-request-id"]) == 32


def test_middleware_skips_access_line_for_health(pipe_logs: LogCapture) -> None:
    # Arrange
    client = _client()

    # Act
    response = client.get("/health")
    live = client.get("/health/live")

    # Assert
    assert response.headers["x-request-id"]
    assert live.status_code == 200
    assert not [line for line in pipe_logs.lines if "GET /health" in line]


def test_middleware_without_access_log_logs_nothing(pipe_logs: LogCapture) -> None:
    # Arrange
    app = FastAPI()
    app.include_router(router)
    app.add_middleware(RequestContextMiddleware, access_log=False)

    # Act
    TestClient(app).get("/sync")

    # Assert
    assert not [line for line in pipe_logs.lines if "GET /sync" in line]


def test_outbound_headers_carry_request_id_and_traceparent(span_exporter: Any) -> None:
    # Arrange
    token = bind_request_id("rid-9")
    tracer = trace.get_tracer("test")

    # Act
    try:
        with tracer.start_as_current_span("parent"):
            headers = outbound_headers()
    finally:
        reset_request_id(token)

    # Assert
    assert headers["X-Request-Id"] == "rid-9"
    assert headers["traceparent"].startswith("00-")


def test_outbound_headers_without_context_are_empty() -> None:
    # Arrange / Act / Assert
    assert outbound_headers() == {}


async def test_middleware_joins_caller_trace_context() -> None:
    # Arrange
    trace_id = "0af7651916cd43dd8448eb211c80319c"
    traceparent = f"00-{trace_id}-b7ad6b7169203331-01"
    seen: dict[str, Any] = {}

    async def app(scope: Any, receive: Any, send: Any) -> None:
        seen["context"] = trace.get_current_span().get_span_context()
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async def receive() -> dict[str, Any]:
        return {"type": "http.request", "body": b""}

    async def send(message: Any) -> None:
        return None

    middleware = RequestContextMiddleware(app, access_log=False)
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/x",
        "headers": [(b"traceparent", traceparent.encode()), (b"tracestate", b"k=v")],
    }

    # Act
    await middleware(scope, receive, send)

    # Assert
    assert format(seen["context"].trace_id, "032x") == trace_id
    assert format(seen["context"].span_id, "016x") == "b7ad6b7169203331"
    assert trace.get_current_span().get_span_context().is_valid is False


# ---- Error paths ---- #


def test_middleware_server_error_logs_error_without_message(pipe_logs: LogCapture) -> None:
    # Arrange
    client = _client()

    # Act
    response = client.get("/boom")

    # Assert
    assert response.status_code == 500
    assert "server secret" not in pipe_logs.text
    assert any("GET /boom 500" in line for line in pipe_logs.at("ERROR"))


@pytest.mark.parametrize("value", [None, "", "x" * 129, "bad id", "a\nb", "Bearer x"])
def test_accept_request_id_malformed_mints_new(value: str | None) -> None:
    # Arrange / Act
    request_id = accept_request_id(value)

    # Assert
    assert request_id != value
    assert len(request_id) == 32


# ---- Edge cases ---- #


async def test_middleware_non_http_scope_passes_through() -> None:
    # Arrange
    calls: list[str] = []

    async def app(scope: Any, receive: Any, send: Any) -> None:
        calls.append(scope["type"])

    middleware = RequestContextMiddleware(app)

    # Act
    await middleware({"type": "lifespan"}, None, None)  # type: ignore[arg-type]

    # Assert
    assert calls == ["lifespan"]


async def test_middleware_replaces_existing_request_id_header() -> None:
    # Arrange
    sent: list[Any] = []

    async def app(scope: Any, receive: Any, send: Any) -> None:
        await send(
            {"type": "http.response.start", "status": 204, "headers": [(b"x-request-id", b"old")]}
        )

    async def send(message: Any) -> None:
        sent.append(message)

    middleware = RequestContextMiddleware(app, access_log=False)

    # Act
    await middleware(
        {"type": "http", "path": "/", "headers": [(b"x-request-id", b"new-1")]},
        None,  # type: ignore[arg-type]
        send,
    )

    # Assert
    assert sent[0]["headers"] == [(b"x-request-id", b"new-1")]
