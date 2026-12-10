"""httpx event hooks that describe outbound calls on the running traced span."""

from __future__ import annotations

import re
from typing import Any

from fantasy_observability.tracing import annotate

_VERSION = re.compile(r"v[0-9]+")


def url_template(path: str) -> str:
    """Return ``path`` with every segment that holds a digit replaced by ``{id}``.

    Version segments such as ``v4`` are kept. The query string is never part of ``path``.

    Args:
        path: URL path, for example ``/api/v4/leagues/123/teams``.

    Returns:
        The templated path, for example ``/api/v4/leagues/{id}/teams``.
    """
    segments = [
        (
            segment
            if not any(char.isdigit() for char in segment) or _VERSION.fullmatch(segment)
            else "{id}"
        )
        for segment in path.split("/")
    ]
    return "/".join(segments) or "/"


async def _on_request(request: Any) -> None:
    """Record host, method and path template on the caller's span."""
    annotate(
        {
            "server.address": request.url.host or "",
            "http.request.method": request.method,
            "url.template": url_template(request.url.path),
        }
    )


async def _on_response(response: Any) -> None:
    """Record the status code on the caller's span."""
    annotate({"http.response.status_code": response.status_code})


def http_event_hooks() -> dict[str, list[Any]]:
    """Return ``event_hooks`` for an ``httpx.AsyncClient`` used inside traced methods.

    The hooks add ``server.address``, ``http.request.method``, ``url.template`` and
    ``http.response.status_code`` to the span of the traced call that sends the request.
    Headers, the query string and bodies are never read. Outside a traced call they do nothing.

    Returns:
        A fresh mapping to pass as ``httpx.AsyncClient(event_hooks=...)``.
    """
    return {"request": [_on_request], "response": [_on_response]}
