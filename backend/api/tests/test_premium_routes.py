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
