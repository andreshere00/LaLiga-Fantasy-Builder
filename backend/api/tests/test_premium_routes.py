# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

from collections.abc import Callable

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fantasy_api.api.deps import set_container
from fantasy_api.main import create_app
from fastapi.testclient import TestClient
from jwt_mint import mint_internal_jwt
from test_container import TEST_LALIGA_BEARER as LALIGA_BEARER
from test_container import build_test_container

LEAGUES_PATH = "/api/v1/competition/1/leagues"
ALL_FLAGS = {
    "formations": True,
    "captain": True,
    "bench": True,
    "coach": True,
    "loan": True,
    "ideal": True,
}


@pytest.fixture
def rsa_pems() -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    public_pem = (
        key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode()
    )
    return private_pem, public_pem


def _league(
    league_id: str = "lg1",
    team_id: str = "99",
    *,
    premium: bool | None = True,
    features: dict[str, object] | None = None,
    configurations: dict[str, object] | None = None,
) -> dict[str, object]:
    config: dict[str, object] = {}
    if features is not None:
        config["premiumFeatures"] = features
    if configurations is not None:
        config["premiumConfigurations"] = configurations
    return {
        "id": league_id,
        "premium": premium,
        "token": "join-secret",
        "config": config,
        "team": {"id": team_id},
    }


def make_client(
    public_pem: str,
    fantasy_handler: Callable[[httpx.Request], httpx.Response],
    *,
    auth_handler: Callable[[httpx.Request], httpx.Response] | None = None,
) -> TestClient:
    container = build_test_container(
        public_pem,
        fantasy_handler=httpx.MockTransport(fantasy_handler),
        auth_handler=httpx.MockTransport(auth_handler) if auth_handler else None,
    )
    app = create_app(settings=container.settings, container=container)
    set_container(container)
    return TestClient(app)


def _get_premium(client: TestClient, token: str, league_id: str = "lg1") -> httpx.Response:
    return client.get(
        f"/leagues/{league_id}/premium",
        headers={"Authorization": f"Bearer {token}"},
    )


# ---- Happy path ---- #


def test_get_premium_all_modules_on_returns_flags_formations_and_terms(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    league = _league(
        features=ALL_FLAGS,
        configurations={
            "loan": {"duration": 1, "maxLoans": 3, "minPercentage": 25, "enableConclude": True},
            "ideal": {"reward": 500_000},
        },
    )

    def fantasy_handler(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url.path == LEAGUES_PATH
        assert request.headers["Authorization"] == f"Bearer {LALIGA_BEARER}"
        assert request.headers["x-lang"] == "es"
        return httpx.Response(200, json=[_league("other", "7"), league])

    with make_client(public_pem, fantasy_handler) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 200
    body = response.json()
    assert body["league_id"] == "lg1"
    assert body["premium"] is True
    assert body["modules"] == ALL_FLAGS
    assert "3,6,1" in body["formations"]
    assert body["loan"] == {
        "duration": 1,
        "max_loans": 3,
        "min_percentage": 25.0,
        "enable_conclude": True,
    }
    assert body["ideal"] == {"reward": 500_000}
    assert LALIGA_BEARER not in response.text
    assert "join-secret" not in response.text


def test_get_premium_standard_league_returns_every_module_off(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    league = _league(premium=False, features=ALL_FLAGS)

    with make_client(public_pem, lambda _r: httpx.Response(200, json=[league])) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 200
    body = response.json()
    assert body["premium"] is False
    assert set(body["modules"].values()) == {False}
    assert "3,6,1" not in body["formations"]
    assert body["loan"] is None
    assert body["ideal"] is None


# ---- Error paths ---- #


def test_get_premium_missing_jwt_returns_401_without_upstream_call(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    _private_pem, public_pem = rsa_pems

    def fantasy_handler(_request: httpx.Request) -> httpx.Response:
        raise AssertionError("Fantasy must not be called without a JWT")

    with make_client(public_pem, fantasy_handler) as client:
        # Act
        response = client.get("/leagues/lg1/premium")

    # Assert
    assert response.status_code == 401
    assert response.json()["error"] == "unauthorized"


def test_get_premium_needs_reauth_returns_401(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)

    def auth_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": "needs_reauth", "detail": "pair again"})

    with make_client(
        public_pem,
        lambda _r: httpx.Response(200, json=[]),
        auth_handler=auth_handler,
    ) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 401
    assert response.json()["error"] == "needs_reauth"


def test_get_premium_fantasy_server_error_hides_upstream_body(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)

    with make_client(public_pem, lambda _r: httpx.Response(503, text="upstream detail")) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 503
    assert response.json()["error"] == "fantasy_error"
    assert "upstream detail" not in response.text
    assert LALIGA_BEARER not in response.text


@pytest.mark.parametrize(
    "upstream",
    [
        httpx.Response(200, json={"unexpected": True}),
        httpx.Response(200, text="<html>not json</html>"),
        httpx.Response(200, json=[{"id": "lg1", "premium": True, "config": "broken"}]),
    ],
)
def test_get_premium_unexpected_payload_returns_502(
    rsa_pems: tuple[str, str],
    upstream: httpx.Response,
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)

    with make_client(public_pem, lambda _r: upstream) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 502
    assert response.json()["error"] == "fantasy_error"


def test_get_premium_league_not_in_caller_list_returns_404(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)

    with make_client(public_pem, lambda _r: httpx.Response(200, json=[_league("other")])) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 404


# ---- Edge cases ---- #


def test_get_premium_flags_null_or_missing_fail_closed(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    league = _league(features={"captain": None, "bench": False, "coach": True})

    with make_client(public_pem, lambda _r: httpx.Response(200, json=[league])) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 200
    assert response.json()["modules"] == {
        "formations": False,
        "captain": False,
        "bench": False,
        "coach": True,
        "loan": False,
        "ideal": False,
    }


def test_get_premium_unrelated_malformed_league_still_resolves_target(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    rows = [
        {"id": "broken", "premium": True, "config": "broken"},
        {"premium": True},
        _league(features={"captain": True}),
    ]

    with make_client(public_pem, lambda _r: httpx.Response(200, json=rows)) as client:
        # Act
        response = _get_premium(client, token)

    # Assert
    assert response.status_code == 200
    assert response.json()["modules"]["captain"] is True


# ---- Lineup write guard ---- #

LINEUP_PATH = "/api/v1/competition/1/teams/99/lineup"


def _lineup(**extra: object) -> dict[str, object]:
    return {
        "goalkeeper": "pt-1",
        "defender": ["pt-2", "pt-3", "pt-4", "pt-5"],
        "midfield": ["pt-6", "pt-7", "pt-8"],
        "striker": ["pt-9", "pt-10", "pt-11"],
        "tactical_formation": [4, 3, 3],
        **extra,
    }


def _guard_handler(
    leagues: httpx.Response,
    calls: list[tuple[str, str]],
) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path))
        if request.url.path == LEAGUES_PATH:
            return leagues
        assert request.method == "PUT"
        assert request.url.path == LINEUP_PATH
        return httpx.Response(200, json={"formation": {"tacticalFormation": [4, 3, 3]}})

    return handler


def _put_lineup(client: TestClient, token: str, body: dict[str, object]) -> httpx.Response:
    return client.put(
        "/teams/99/lineup",
        headers={"Authorization": f"Bearer {token}"},
        json=body,
    )


def test_put_lineup_entitled_captain_reads_leagues_then_writes(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    leagues = httpx.Response(200, json=[_league(features={"captain": True})])

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(captain="pt-9"))

    # Assert
    assert response.status_code == 200
    assert calls == [("GET", LEAGUES_PATH), ("PUT", LINEUP_PATH)]


def test_put_lineup_without_premium_fields_skips_leagues_read(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    leagues = httpx.Response(200, json=[_league(premium=False)])

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(captain=None))

    # Assert
    assert response.status_code == 200
    assert calls == [("PUT", LINEUP_PATH)]


@pytest.mark.parametrize(
    ("league", "extra"),
    [
        (_league(premium=False, features=ALL_FLAGS), {"captain": "pt-9"}),
        (_league(features={"captain": True}), {"bench": {"goalkeeper": "pt-12"}}),
        (_league(features={"captain": True}), {"tactical_formation": [3, 6, 1]}),
        (_league(team_id="7", features=ALL_FLAGS), {"coach": "pt-20"}),
    ],
    ids=["standard-league", "module-off", "premium-formation-off", "team-not-in-leagues"],
)
def test_put_lineup_unavailable_module_returns_422_without_write(
    rsa_pems: tuple[str, str],
    league: dict[str, object],
    extra: dict[str, object],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    leagues = httpx.Response(200, json=[league])

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(**extra))

    # Assert
    assert response.status_code == 422
    assert response.json()["error"] == "premium_feature_unavailable"
    assert ("PUT", LINEUP_PATH) not in calls
    assert LALIGA_BEARER not in response.text


def test_put_lineup_leagues_read_failure_blocks_premium_write(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    leagues = httpx.Response(503, text="upstream detail")

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(captain="pt-9"))

    # Assert
    assert response.status_code == 503
    assert "upstream detail" not in response.text
    assert calls == [("GET", LEAGUES_PATH)]


def test_put_lineup_unrelated_malformed_league_allows_entitled_write(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    rows = [
        {"id": "broken", "premium": True, "config": "broken", "team": {"id": "5"}},
        _league(features={"captain": True}),
    ]
    leagues = httpx.Response(200, json=rows)

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(captain="pt-9"))

    # Assert
    assert response.status_code == 200
    assert calls == [("GET", LEAGUES_PATH), ("PUT", LINEUP_PATH)]


def test_put_lineup_target_league_malformed_returns_502_without_write(
    rsa_pems: tuple[str, str],
) -> None:
    # Arrange
    private_pem, public_pem = rsa_pems
    token = mint_internal_jwt(private_pem)
    calls: list[tuple[str, str]] = []
    rows = [{"id": "lg1", "premium": True, "config": "broken", "team": {"id": "99"}}]
    leagues = httpx.Response(200, json=rows)

    with make_client(public_pem, _guard_handler(leagues, calls)) as client:
        # Act
        response = _put_lineup(client, token, _lineup(captain="pt-9"))

    # Assert
    assert response.status_code == 502
    assert response.json()["error"] == "fantasy_error"
    assert calls == [("GET", LEAGUES_PATH)]


def test_openapi_premium_errors_are_declared(rsa_pems: tuple[str, str]) -> None:
    # Arrange
    _private_pem, public_pem = rsa_pems

    with make_client(public_pem, lambda _r: httpx.Response(200, json=[])) as client:
        # Act
        paths = client.get("/openapi.json").json()["paths"]

    # Assert
    assert "404" in paths["/leagues/{league_id}/premium"]["get"]["responses"]
    lineup_422 = paths["/teams/{team_id}/lineup"]["put"]["responses"]["422"]
    refs = lineup_422["content"]["application/json"]["schema"]["anyOf"]
    assert {ref["$ref"].rsplit("/", 1)[-1] for ref in refs} == {
        "ErrorResponse",
        "HTTPValidationError",
    }
