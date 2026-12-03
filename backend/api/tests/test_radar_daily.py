"""The daily cadence claims one Madrid day, runs on any weekday and refetches yesterday's data."""

# ---- Mocks, fixtures & helpers ---- #

from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest
from fantasy_api.cli import radar_sync
from fantasy_api.radar.catalog import build_inventory
from fantasy_api.radar.discovery import daily_slot, is_slot_claimed, madrid_day_start
from fantasy_api.radar.files import atomic_json, read_json
from fantasy_api.services import radar_jobs
from test_radar_discovery import weekly_args
from test_radar_sync import inputs


def prepare(tmp_path, monkeypatch, *, day="2026-12-02"):
    """Write the reviewed inputs and stub every network edge of the scheduled command."""
    _, registry, audits, _, _ = inputs(tmp_path)
    raw = [
        {"id": i, "nickname": f"Player {i}", "teamId": team, "positionId": 3}
        for i, team in [(1, 4), (2, 15)]
    ]
    catalog = build_inventory(raw, "2026-27")
    for name, model in [("catalog", catalog), ("registry", registry), ("audits", audits)]:
        atomic_json(tmp_path / f"{name}.json", model.model_dump(mode="json"))
    atomic_json(tmp_path / "observations.json", {"profiles": []})
    today = {"day": day}
    monkeypatch.setattr(radar_jobs, "daily_slot", lambda: (today["day"], True))
    public = AsyncMock(return_value=raw)
    monkeypatch.setattr(radar_sync, "_public_catalog", public)
    scraper = AsyncMock()
    monkeypatch.setattr(radar_sync, "ScrapingClient", lambda **kwargs: scraper)
    fetch = AsyncMock(return_value={"success": 1})
    monkeypatch.setattr(radar_sync, "fetch_tasks", fetch)
    return public, fetch, today


# ---- Happy path ---- #


def test_daily_cadence_runs_once_per_day_and_again_the_next_day(tmp_path, monkeypatch):
    public, _, today = prepare(tmp_path, monkeypatch)
    args = weekly_args(tmp_path, cadence="daily")

    first = radar_sync._weekly(args)
    repeat = radar_sync._weekly(args)
    today["day"] = "2026-12-03"
    next_day = radar_sync._weekly(args)

    assert first["status"] == "complete"
    assert first["cadence"] == "daily"
    assert repeat["due"] is False
    assert next_day["status"] == "complete"
    assert public.await_count == 2
    assert read_json(tmp_path / "weekly-attempt.json")["week"] == "2026-12-03"


def test_daily_cadence_refetches_profiles_saved_before_today(tmp_path, monkeypatch):
    _, fetch, _ = prepare(tmp_path, monkeypatch)

    radar_sync._weekly(weekly_args(tmp_path, cadence="daily"))

    assert fetch.await_args.kwargs["fresh_since"] == madrid_day_start()


@pytest.mark.parametrize("cadence", ["weekly", "daily"])
def test_weekly_command_explicit_refresh_days_is_honoured(tmp_path, monkeypatch, cadence):
    _, fetch, _ = prepare(tmp_path, monkeypatch)
    monkeypatch.setattr(radar_jobs, "weekly_slot", lambda day: ("2026-W49", True))

    radar_sync._weekly(weekly_args(tmp_path, cadence=cadence, refresh_days=3))

    assert fetch.await_args.kwargs["refresh_days"] == 3
    assert "fresh_since" not in fetch.await_args.kwargs


def test_madrid_day_start_afternoon_fetch_of_previous_day_is_older():
    start = madrid_day_start(now=datetime(2026, 12, 3, 6, 10, tzinfo=UTC))

    assert datetime(2026, 12, 2, 14, 0, tzinfo=UTC) < start
    assert start == datetime(2026, 12, 2, 23, 0, tzinfo=UTC)


# ---- Error paths ---- #


@pytest.mark.parametrize(
    "state, slot, expected",
    [
        ({"week": "2026-W49", "date": "2026-12-02"}, "2026-12-02", True),
        ({"week": "2026-W49", "date": "2026-12-02"}, "2026-12-03", False),
        ({"week": "2026-W49"}, "2026-12-02", True),
        ({"week": "2026-12-02"}, "2026-W49", True),
        ({"week": "2026-12-02"}, "2026-W50", False),
        ({}, "2026-12-02", False),
    ],
)
def test_is_slot_claimed_after_cadence_change_keeps_used_slot(state, slot, expected):
    assert is_slot_claimed(state, slot, "wed") is expected


@pytest.mark.parametrize("first, second", [("weekly", "daily"), ("daily", "weekly")])
def test_run_weekly_cadence_switched_same_day_makes_no_second_request(
    tmp_path, monkeypatch, first, second
):
    public, _, _ = prepare(tmp_path, monkeypatch)
    monkeypatch.setattr(radar_jobs, "weekly_slot", lambda day: ("2026-W49", True))
    public.side_effect = ValueError("source unavailable")

    with pytest.raises(ValueError):
        radar_sync._weekly(weekly_args(tmp_path, cadence=first))
    again = radar_sync._weekly(weekly_args(tmp_path, cadence=second))

    assert again["due"] is False
    public.assert_awaited_once()


def test_daily_cadence_failed_attempt_cannot_repeat_network_same_day(tmp_path, monkeypatch):
    public, _, _ = prepare(tmp_path, monkeypatch)
    public.side_effect = ValueError("source unavailable")

    with pytest.raises(ValueError):
        radar_sync._weekly(weekly_args(tmp_path, cadence="daily"))
    again = radar_sync._weekly(weekly_args(tmp_path, cadence="daily"))

    assert again["due"] is False
    public.assert_awaited_once()


def test_daily_cadence_check_claims_no_slot_and_makes_no_request(tmp_path, monkeypatch):
    public, fetch, _ = prepare(tmp_path, monkeypatch)

    result = radar_sync._weekly(weekly_args(tmp_path, cadence="daily", check=True))

    assert result["due"] is True
    assert not (tmp_path / "weekly-attempt.json").exists()
    public.assert_not_called()
    fetch.assert_not_called()


# ---- Edge cases ---- #


def test_weekly_cadence_stays_the_default_and_keeps_its_refresh_threshold(tmp_path):
    args = weekly_args(tmp_path)

    assert args.cadence == "weekly"
    assert radar_sync._freshness(args) == {"refresh_days": 1}


@pytest.mark.parametrize(
    "when, expected",
    [
        (datetime(2026, 12, 2, 22, 30, tzinfo=UTC), "2026-12-02"),
        (datetime(2026, 12, 2, 23, 30, tzinfo=UTC), "2026-12-03"),
        (datetime(2026, 7, 1, 22, 30, tzinfo=UTC), "2026-07-02"),
    ],
)
def test_daily_slot_follows_the_madrid_calendar_day(when, expected):
    assert daily_slot(now=when) == (expected, True)
