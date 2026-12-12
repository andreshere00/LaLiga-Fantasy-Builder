"""CLI to fetch LaLiga Fantasy buyout shield status via the local API."""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

import httpx

from fantasy_api.cli.common import add_common_cli_args, api_get, path_segment, resolve_jwt
from fantasy_api.observability import cli_command


@cli_command("fantasy-buyout")
def main(argv: list[str] | None = None) -> int:
    """Use an application Bearer JWT and print shield status (read-only).

    Environment (optional if flags are set):
        INTERNAL_JWT — skip token exchange when already minted
        FANTASY_AUTH_BASE — auth origin (default ``http://localhost:8000``)
        FANTASY_API_BASE — Fantasy Builder API origin
            (default ``http://localhost:8001``)

    Args:
        argv: Optional CLI arguments.

    Returns:
        Process exit code.
    """
    parser = argparse.ArgumentParser(
        description=(
            "LaLiga Fantasy Builder — squad-entry shield status via the local "
            "API (read-only; no pay, increase, or activate)"
        ),
    )
    add_common_cli_args(parser)
    parser.add_argument(
        "--league-id",
        required=True,
        help="League id",
    )
    parser.add_argument(
        "--player-team-id",
        required=True,
        help="Squad-entry id (playerTeamId)",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print raw JSON instead of a text summary",
    )
    args = parser.parse_args(argv)

    jwt = resolve_jwt(args, command="fantasy-buyout")
    if jwt is None:
        return 1

    try:
        lid_path = path_segment(args.league_id)
        pt_path = path_segment(args.player_team_id)
        shield = api_get(
            args.api_base,
            f"/buyout/leagues/{lid_path}/player-teams/{pt_path}/shield",
            jwt=jwt,
        )
    except httpx.HTTPError as exc:
        print(f"HTTP error: {exc}", file=sys.stderr)
        return 1
    except RuntimeError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    report = {
        "league_id": args.league_id,
        "player_team_id": args.player_team_id,
        "shield": shield,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        _print_shield(args.league_id, args.player_team_id, shield)
    return 0


def _print_shield(league_id: str, player_team_id: str, shield: Any) -> None:
    """Print a one-line shield summary."""
    shielded = shield.get("isShielded") if isinstance(shield, dict) else None
    if shielded is True:
        state = "shielded"
    elif shielded is False:
        state = "not shielded"
    else:
        state = "status unknown"
    print(f"League {league_id} squad entry {player_team_id}: {state}.")
