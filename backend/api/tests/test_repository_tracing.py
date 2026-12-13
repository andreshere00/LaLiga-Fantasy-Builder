"""Repositories: exactly the listed writes and state methods are traced, never retried."""

from __future__ import annotations

from typing import Any

import httpx
import pytest
from fantasy_api.clients.laliga_fantasy import LaligaFantasyClient
from fantasy_api.domain.errors import UpstreamError
from fantasy_api.repositories.application_database import ApplicationDatabase
from fantasy_api.repositories.auto_market import AutoMarketRepository, AutoMarketSession
from fantasy_api.repositories.auto_market_writer import AutoMarketWriter
from fantasy_api.repositories.buyout import BuyoutRepository
from fantasy_api.repositories.market import MarketRepository
from fantasy_api.repositories.scouting import ScoutingRepository, ScoutingSession
from fantasy_api.repositories.teams import TeamsRepository
from fantasy_observability import traced_methods
from jwt_mint import mint_internal_jwt
from test_container import TEST_LALIGA_BEARER as LALIGA_BEARER
from test_teams import _valid_lineup_payload, make_client, rsa_pems  # noqa: F401

# ---- Mocks, fixtures & helpers ---- #

DATABASE = {"start", "ready"}
EXPECTED = {
    ApplicationDatabase: DATABASE,
    AutoMarketRepository: DATABASE | {"due"},
    AutoMarketSession: {
        "claim",
        "release",
        "finish",
        "note",
        "health",
        "arm",
        "replace",
        "resume",
        "cancel",
        "deactivate_if_idle",
        "delete_account",
    },
    AutoMarketWriter: {
        "list_player",
        "accept_offer",
        "place_bid",
        "pay_clause",
        "raise_clause",
    },
    BuyoutRepository: {"pay_buyout", "increase_buyout", "activate_shield"},
    MarketRepository: {
        "create_bid",
        "update_bid",
        "cancel_bid",
        "create_listing",
        "create_immediate_sale",
        "delete_listing",
        "accept_offer",
        "reject_offer",
        "create_direct_offer",
        "cancel_offer",
    },
    ScoutingRepository: DATABASE | {"due"},
    ScoutingSession: {"add", "remove", "watch", "observe", "health", "read", "delete_account"},
    TeamsRepository: {"put_lineup"},
}


def _ancestors(span: Any, by_id: dict[int, Any]) -> list[int]:
    ids: list[int] = []
    while span.parent is not None and span.parent.span_id in by_id:
        ids.append(span.parent.span_id)
        span = by_id[span.parent.span_id]
    return ids


def _writer(handler: Any) -> tuple[AutoMarketWriter, LaligaFantasyClient]:
    client = LaligaFantasyClient(
        origin="https://fantasy.test", transport=httpx.MockTransport(handler)
    )
    return AutoMarketWriter(client, competition_id=1), client


# ---- Happy path ---- #


@pytest.mark.parametrize("cls", list(EXPECTED), ids=lambda cls: cls.__name__)
def test_traced_methods_repository_matches_listed_methods(cls: type) -> None:
    # Arrange / Act
    names = traced_methods(cls)

    # Assert
    assert names == EXPECTED[cls]


def test_put_lineup_repository_span_is_child_of_route_span(
    rsa_pems: tuple[str, str], span_exporter: Any  # noqa: F811
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)

    def fantasy_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"formation": {}})

    with make_client(public_pem, fantasy_handler) as client:
        # Act
        response = client.put(
            "/teams/99/lineup",
            headers={"Authorization": f"Bearer {token}"},
            json=_valid_lineup_payload(),
        )

    # Assert
    assert response.status_code == 200
    finished = span_exporter.get_finished_spans()
    by_id = {span.context.span_id: span for span in finished}
    (route,) = [s for s in finished if s.attributes.get("layer") == "route"]
    (repository,) = [s for s in finished if s.attributes.get("layer") == "repository"]
    (put_json,) = [s for s in finished if s.name.endswith("LaligaFantasyClient.put_json")]
    assert put_json.parent.span_id == repository.context.span_id
    assert route.context.span_id in _ancestors(repository, by_id)
    assert repository.name.endswith("TeamsRepository.put_lineup")
    assert LALIGA_BEARER not in str([dict(s.attributes) for s in finished])


async def test_place_bid_wrapped_write_is_sent_once(span_exporter: Any) -> None:
    # Arrange
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={})

    writer, client = _writer(handler)

    # Act
    try:
        await writer.place_bid("bearer", "7", "11", 1000)
    finally:
        await client.aclose()

    # Assert
    assert len(calls) == 1
    names = [span.name for span in span_exporter.get_finished_spans()]
    assert sum(name.endswith("AutoMarketWriter.place_bid") for name in names) == 1


# ---- Error paths ---- #


async def test_place_bid_failing_write_is_sent_once_and_propagates(span_exporter: Any) -> None:
    # Arrange
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(503, text="busy")

    writer, client = _writer(handler)

    # Act
    try:
        with pytest.raises(UpstreamError) as caught:
            await writer.place_bid("bearer", "7", "11", 1000)
    finally:
        await client.aclose()

    # Assert
    assert caught.value.status_code == 503
    assert len(calls) == 1
    (span,) = [
        s
        for s in span_exporter.get_finished_spans()
        if s.name.endswith("AutoMarketWriter.place_bid")
    ]
    assert span.attributes["error.type"] == "UpstreamError"


# ---- Edge cases ---- #


async def test_start_without_url_raises_once_without_touching_a_pool(span_exporter: Any) -> None:
    # Arrange
    database = ApplicationDatabase("", "test")

    # Act
    with pytest.raises(UpstreamError) as caught:
        await database.start()

    # Assert
    assert caught.value.status_code == 503
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["layer"] == "repository"
    assert "postgres" not in str(dict(span.attributes))
