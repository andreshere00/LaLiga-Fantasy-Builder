"""CLIs: logs on stderr, unchanged stdout, one root span per run, flushed before exit."""

from __future__ import annotations

import importlib
import json
import logging
from pathlib import Path
from typing import Any

import pytest
from fantasy_api import observability
from fantasy_api.observability import cli_command
from fantasy_api.radar.files import atomic_json
from fantasy_api.schemas.player_radar import RadarStore
from test_radar_sync import inputs

# ---- Mocks, fixtures & helpers ---- #

CLI_MODULES = {
    "buyout": "fantasy-buyout",
    "calendar": "fantasy-calendar",
    "clubs": "fantasy-clubs",
    "leagues": "fantasy-leagues",
    "lineup_builder": "fantasy-lineup-builder",
    "market": "fantasy-market",
    "player_stats": "fantasy-player-stats",
    "players": "fantasy-players",
    "radar_sync": "fantasy-radar-sync",
    "scouting": "fantasy-scouting",
    "standings": "fantasy-standings",
    "teams": "fantasy-teams",
}


@pytest.fixture
def flushes(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """Count flushes and how many spans had ended when each one ran."""
    calls: list[int] = []
    real = observability.flush

    def counting() -> None:
        calls.append(1)
        real()

    monkeypatch.setattr(observability, "flush", counting)
    return calls


@cli_command("fantasy-example")
def _example(argv: list[str] | None = None) -> int:
    logging.getLogger("fantasy_api.cli.example").info("reading")
    print(json.dumps({"rows": argv or []}))
    return 0


@cli_command("fantasy-broken")
def _broken(argv: list[str] | None = None) -> int:
    raise ValueError("bad flag")


# ---- Happy path ---- #


@pytest.mark.parametrize("module", list(CLI_MODULES))
def test_cli_command_every_entry_point_is_wrapped(module: str) -> None:
    # Arrange
    cli = importlib.import_module(f"fantasy_api.cli.{module}")

    # Act
    command = getattr(cli.main, "__cli_command__", None)

    # Assert
    assert command == CLI_MODULES[module]


def test_cli_command_logs_on_stderr_and_keeps_stdout_json(
    capsys: pytest.CaptureFixture[str], span_exporter: Any, flushes: list[int]
) -> None:
    # Act
    code = _example(["a"])

    # Assert
    captured = capsys.readouterr()
    assert code == 0
    assert captured.out == '{"rows": ["a"]}\n'
    assert "reading" in captured.err
    assert "cli.fantasy-example" in captured.err
    (span,) = span_exporter.get_finished_spans()
    assert span.name == "cli.fantasy-example"
    assert span.parent is None
    assert span.attributes["layer"] == "cli"
    assert flushes == [1]


def test_radar_sync_plan_opens_one_root_span(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], span_exporter: Any
) -> None:
    # Arrange
    from fantasy_api.cli.radar_sync import main

    catalog, registry, audits, imported, _ = inputs(tmp_path, "imported")
    atomic_json(tmp_path / "catalog.json", catalog.model_dump(mode="json"))
    atomic_json(tmp_path / "registry.json", registry.model_dump(mode="json"))
    atomic_json(tmp_path / "audits.json", audits.model_dump(mode="json"))
    atomic_json(tmp_path / "imports.json", RadarStore(snapshots=[imported]).model_dump(mode="json"))
    flags = ["--work-dir", str(tmp_path), "--registry", str(tmp_path / "registry.json")]
    flags += ["--audits", str(tmp_path / "audits.json"), "--captures", str(tmp_path)]

    # Act
    code = main(["plan", *flags])

    # Assert
    assert code == 0
    json.loads(capsys.readouterr().out)
    roots = [span for span in span_exporter.get_finished_spans() if span.parent is None]
    assert [span.name for span in roots] == ["cli.fantasy-radar-sync"]


# ---- Error paths ---- #


def test_cli_command_exception_propagates_and_still_flushes(
    span_exporter: Any, flushes: list[int]
) -> None:
    # Act
    with pytest.raises(ValueError, match="bad flag"):
        _broken([])

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.attributes["error.type"] == "ValueError"
    assert flushes == [1]


# ---- Edge cases ---- #


def test_configure_cli_uses_the_cli_service_name(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    monkeypatch.delenv("OTEL_SERVICE_NAME", raising=False)

    # Act
    state = observability.configure_cli()

    # Assert
    assert state.service == "api-cli"
