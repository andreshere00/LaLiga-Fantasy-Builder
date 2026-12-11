# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import json
import logging
import os
import sys

import pytest

from fantasy_observability.formatter import (
    JsonFormatter,
    LineLimits,
    PipeFormatter,
    dotted_path,
    single_line,
)
from fantasy_observability.settings import ObservabilitySettings

_PATH = "/repo/backend/api/src/fantasy_api/clients/openweather.py"


def _record(
    msg: str = "hello",
    *,
    pathname: str = _PATH,
    level: int = logging.INFO,
    exc_info: object = None,
    **extra: object,
) -> logging.LogRecord:
    record = logging.LogRecord("fantasy_api", level, pathname, 7, msg, None, exc_info)  # type: ignore[arg-type]
    record.created = 1765368221.512  # 2025-12-10 12:03:41.512 UTC
    for key, value in extra.items():
        setattr(record, key, value)
    return record


# ---- Happy path ---- #


def test_pipe_formatter_full_record_renders_seven_fields() -> None:
    # Arrange
    record = _record(
        "Weather loaded",
        method_or_function="Weather.forecast(self) -> dict",
        latency_ms=12.344,
    )

    # Act
    line = PipeFormatter().format(record)

    # Assert
    assert line == (
        "12:03:41.512 | 2025-12-10 | backend.api.src.fantasy_api.clients.openweather.py | "
        "Weather.forecast(self) -> dict | INFO | Weather loaded | 12.34 ms"
    )


def test_pipe_formatter_without_latency_renders_dash() -> None:
    # Arrange
    record = _record()
    record.funcName = "load"

    # Act
    line = PipeFormatter().format(record)

    # Assert
    assert line.endswith("| load | INFO | hello | -")


@pytest.mark.parametrize(
    ("pathname", "expected"),
    [
        (_PATH, "backend.api.src.fantasy_api.clients.openweather.py"),
        ("/app/src/fantasy_api/main.py", "fantasy_api.main.py"),
        (
            "/app/.venv/lib/python3.14/site-packages/fantasy_observability/meta.py",
            "fantasy_observability.meta.py",
        ),
        ("<stdin>", "<stdin>"),
        ("/opt/thing/Makefile", "opt.thing.Makefile"),
    ],
)
def test_dotted_path_known_layouts_are_relative(pathname: str, expected: str) -> None:
    # Arrange / Act / Assert
    assert dotted_path(pathname) == expected


def test_dotted_path_under_cwd_is_relative_to_cwd(
    tmp_path: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Arrange
    monkeypatch.chdir(tmp_path)
    pathname = os.path.join(os.getcwd(), "tool", "run.py")

    # Act / Assert
    assert dotted_path(pathname) == "tool.run.py"


def test_json_formatter_carries_same_fields_and_extras() -> None:
    # Arrange
    record = _record(
        "done",
        method_or_function="Job.run()",
        latency_ms=1.5,
        trace_id="a" * 32,
        request_id="rid",
        event="tick",
        count=3,
    )

    # Act
    payload = json.loads(JsonFormatter().format(record))

    # Assert
    assert payload["time"] == "12:03:41.512"
    assert payload["date"] == "2025-12-10"
    assert payload["path"] == "backend.api.src.fantasy_api.clients.openweather.py"
    assert payload["method"] == "Job.run()"
    assert payload["latency_ms"] == 1.5
    assert payload["trace_id"] == "a" * 32
    assert payload["request_id"] == "rid"
    assert payload["event"] == "tick"
    assert payload["count"] == 3


def test_line_limits_from_settings_reads_caps() -> None:
    # Arrange
    settings = ObservabilitySettings(log_max_path_chars=10, log_max_line_chars=50)

    # Act
    limits = LineLimits.from_settings(settings)

    # Assert
    assert (limits.path, limits.method, limits.message, limits.line) == (10, 60, 200, 50)


# ---- Edge cases ---- #


def test_pipe_formatter_long_path_is_cut_on_the_left() -> None:
    # Arrange
    record = _record(pathname="/repo/backend/" + "deep/" * 30 + "leaf_module.py")

    # Act
    path_field = PipeFormatter().format(record).split(" | ")[2]

    # Assert
    assert len(path_field) == 60
    assert path_field.startswith("…")
    assert path_field.endswith("leaf_module.py")


def test_pipe_formatter_long_signature_is_cut_on_the_right() -> None:
    # Arrange
    record = _record(method_or_function="Svc.method(" + "a: int, " * 40 + ") -> None")

    # Act
    method_field = PipeFormatter().format(record).split(" | ")[3]

    # Assert
    assert len(method_field) == 60
    assert method_field.startswith("Svc.method(")
    assert method_field.endswith("…")


def test_pipe_formatter_long_message_is_capped() -> None:
    # Arrange
    record = _record("x" * 1000)

    # Act
    message_field = PipeFormatter().format(record).split(" | ")[5]

    # Assert
    assert len(message_field) == 200
    assert message_field.endswith("…")


def test_pipe_formatter_line_cap_applies_last() -> None:
    # Arrange
    limits = LineLimits(path=60, method=60, message=200, line=80)
    record = _record("y" * 300, method_or_function="m" * 100)

    # Act
    line = PipeFormatter(limits).format(record)

    # Assert
    assert len(line) == 80
    assert line.endswith("…")


def test_pipe_formatter_separators_and_newlines_are_escaped() -> None:
    # Arrange
    record = _record("a | b\nc\rd \\ e")

    # Act
    line = PipeFormatter().format(record)

    # Assert
    assert "\n" not in line
    assert line.count(" | ") == 6
    assert "a \\| b\\nc\\rd \\\\ e" in line


def test_pipe_formatter_exception_shows_type_only() -> None:
    # Arrange
    try:
        raise ValueError("Bearer leaked-token")
    except ValueError:
        exc_info = sys.exc_info()
    record = _record("boom", level=logging.ERROR, exc_info=exc_info)

    # Act
    line = PipeFormatter().format(record)

    # Assert
    assert "boom [ValueError]" in line
    assert "leaked-token" not in line


def test_pipe_formatter_bad_format_args_uses_raw_message() -> None:
    # Arrange
    record = _record("value %d")
    record.args = ("nan",)

    # Act
    line = PipeFormatter().format(record)

    # Assert
    assert "| value %d |" in line


def test_json_formatter_long_line_drops_extras_then_cuts_message() -> None:
    # Arrange
    limits = LineLimits(path=60, method=60, message=200, line=320)
    record = _record("z" * 200, event="e" * 200, detail="d" * 200)

    # Act
    line = JsonFormatter(limits).format(record)
    payload = json.loads(line)

    # Assert
    assert len(line) <= 320
    assert "event" not in payload
    assert payload["message"].endswith("…")


def test_json_formatter_line_fits_after_dropping_extras_keeps_message() -> None:
    # Arrange
    limits = LineLimits(path=60, method=60, message=200, line=400)
    record = _record("short", event="e" * 200, detail="d" * 200)

    # Act
    payload = json.loads(JsonFormatter(limits).format(record))

    # Assert
    assert payload["message"] == "short"
    assert "detail" not in payload


def test_single_line_plain_text_is_unchanged() -> None:
    # Arrange / Act / Assert
    assert single_line("plain") == "plain"
