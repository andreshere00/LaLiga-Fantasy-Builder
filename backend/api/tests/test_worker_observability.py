"""Workers: one root span per tick, audited writes, never re-invoked, flushed on SIGTERM."""

from __future__ import annotations

import asyncio
import os
import signal
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from fantasy_api import auto_market_worker, scouting_worker
from fantasy_api.config import Settings
from fantasy_api.domain.errors import UpstreamError
from fantasy_api.observability import cancel_on_sigterm, observability_settings
from fantasy_api.services import auto_market_executor
from fantasy_api.services.auto_market_executor import AutoMarketExecutor

# ---- Mocks, fixtures & helpers ---- #


class _Session:
    """Records claim, release and finish calls in one shared journal."""

    def __init__(self, journal: list[str], won: bool) -> None:
        self._journal = journal
        self._won = won

    async def claim(self, rule_id: int, state: str, version: int) -> bool:
        self._journal.append("claim")
        return self._won

    async def release(self, *args: Any) -> None:
        self._journal.append("release")

    async def finish(self, *args: Any, **kwargs: Any) -> None:
        self._journal.append(f"finish:{args[2]}")


def _executor(journal: list[str], *, won: bool = True) -> AutoMarketExecutor:
    @asynccontextmanager
    async def session(owner: str) -> Any:
        yield _Session(journal, won)

    repository = SimpleNamespace(session=session)
    return AutoMarketExecutor(repository, None, None, None)  # type: ignore[arg-type]


def _item(rule_id: int = 41) -> Any:
    return SimpleNamespace(rule=SimpleNamespace(id=rule_id, state="armed"), version=3)


async def _write(executor: AutoMarketExecutor, call: Any) -> None:
    await executor._write("owner-sub", _item(), None, "bid", 125_000, call, "done")  # type: ignore[arg-type]


def _audit_lines(pipe_logs: Any) -> list[str]:
    return [line for line in pipe_logs.at("INFO") if "auto_market_write" in line]


# ---- Happy path ---- #


async def test_write_success_claims_then_writes_once_and_audits(
    pipe_logs: Any, span_exporter: Any
) -> None:
    # Arrange
    journal: list[str] = []

    async def call() -> None:
        journal.append("write")

    # Act
    await _write(_executor(journal), call)

    # Assert
    assert journal == ["claim", "write", "finish:done"]
    (line,) = _audit_lines(pipe_logs)
    assert "rule=41 action=bid claim=won outcome=ok" in line
    assert "125000" not in pipe_logs.text
    (span,) = [s for s in span_exporter.get_finished_spans() if s.name.endswith("._write")]
    assert span.attributes["auto_market.rule_id"] == 41
    assert span.attributes["auto_market.outcome"] == "ok"
    assert "125000" not in str(dict(span.attributes))


async def test_tick_opens_one_root_span_with_few_info_lines(
    pipe_logs: Any, span_exporter: Any
) -> None:
    # Arrange
    repository = SimpleNamespace(due=AsyncMock(return_value=[("a", "l1"), ("b", "l2")]))
    executor = SimpleNamespace(evaluate=AsyncMock(side_effect=[RuntimeError("secret"), None]))
    tick = auto_market_worker.AutoMarketTick(SimpleNamespace(repository=repository), executor)

    # Act
    due = await tick.tick()

    # Assert
    assert due == 2
    (span,) = span_exporter.get_finished_spans()
    assert span.parent is None
    assert span.attributes["layer"] == "worker"
    assert len(pipe_logs.at("INFO")) <= 10
    assert "secret" not in pipe_logs.text
    assert "error=RuntimeError" in pipe_logs.text


async def test_scouting_tick_opens_one_root_span(span_exporter: Any) -> None:
    # Arrange
    repository = SimpleNamespace(
        due=AsyncMock(return_value=[("a", "l1")]), metrics=AsyncMock(return_value={})
    )
    service = SimpleNamespace(repository=repository, evaluate=AsyncMock())
    tick = scouting_worker.ScoutingTick(service)

    # Act
    await tick.tick()

    # Assert
    (span,) = span_exporter.get_finished_spans()
    assert span.parent is None
    assert span.name.endswith("ScoutingTick.tick")


def test_observability_settings_worker_name_applies_when_env_is_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Arrange
    monkeypatch.delenv("OTEL_SERVICE_NAME", raising=False)

    # Act
    shared = observability_settings(
        Settings(_env_file=None),
        env_file=None,
        service_name="laliga-fantasy-builder-auto-market-worker",
    )

    # Assert
    assert shared.otel_service_name == "laliga-fantasy-builder-auto-market-worker"


# ---- Error paths ---- #


async def test_write_failure_is_sent_once_recorded_and_audited(pipe_logs: Any) -> None:
    # Arrange
    journal: list[str] = []

    async def call() -> None:
        journal.append("write")
        raise UpstreamError("busy", status_code=503)

    # Act
    await _write(_executor(journal), call)

    # Assert
    assert journal == ["claim", "write", "finish:failed"]
    (line,) = _audit_lines(pipe_logs)
    assert "claim=won outcome=failed" in line


async def test_write_refused_releases_claim_and_reraises_once(pipe_logs: Any) -> None:
    # Arrange
    journal: list[str] = []

    async def call() -> None:
        journal.append("write")
        raise UpstreamError("limited", status_code=429)

    # Act
    with pytest.raises(UpstreamError):
        await _write(_executor(journal), call)

    # Assert
    assert journal == ["claim", "write", "release"]
    assert "outcome=released" in _audit_lines(pipe_logs)[0]


async def test_write_unknown_result_is_not_retried(pipe_logs: Any) -> None:
    # Arrange
    journal: list[str] = []

    async def call() -> None:
        journal.append("write")
        raise RuntimeError("socket reset")

    # Act
    await _write(_executor(journal), call)

    # Assert
    assert journal == ["claim", "write", "finish:failed"]
    assert "outcome=unknown" in _audit_lines(pipe_logs)[0]


# ---- Edge cases ---- #


async def test_write_lost_claim_never_writes(pipe_logs: Any) -> None:
    # Arrange
    journal: list[str] = []
    call = AsyncMock()

    # Act
    await _write(_executor(journal, won=False), call)

    # Assert
    call.assert_not_awaited()
    assert journal == ["claim"]
    assert "claim=lost outcome=skipped" in _audit_lines(pipe_logs)[0]


async def test_write_audit_failure_never_stops_the_write(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    journal: list[str] = []

    def broken(attributes: Any) -> None:
        raise RuntimeError("exporter down")

    monkeypatch.setattr(auto_market_executor, "annotate", broken)

    async def call() -> None:
        journal.append("write")

    # Act
    await _write(_executor(journal), call)

    # Assert
    assert journal == ["claim", "write", "finish:done"]


async def test_run_worker_sigterm_cancels_and_flushes(monkeypatch: pytest.MonkeyPatch) -> None:
    # Arrange
    flushed = AsyncMock()
    monkeypatch.setattr(auto_market_worker, "flush", lambda: flushed())
    repository = SimpleNamespace(start=AsyncMock(), due=AsyncMock(return_value=[]))
    container = SimpleNamespace(
        auto_market_service=SimpleNamespace(repository=repository),
        auto_market_executor=SimpleNamespace(evaluate=AsyncMock()),
        settings=SimpleNamespace(auto_market_service_token="worker"),
        aclose=AsyncMock(),
    )
    monkeypatch.setattr(auto_market_worker, "build_container", lambda: container)

    async def sleep(seconds: float) -> None:
        os.kill(os.getpid(), signal.SIGTERM)
        await asyncio.Event().wait()

    monkeypatch.setattr(auto_market_worker.asyncio, "sleep", sleep)

    # Act
    task = asyncio.ensure_future(auto_market_worker.run_worker())
    with pytest.raises(asyncio.CancelledError):
        await task

    # Assert
    container.aclose.assert_awaited_once()
    flushed.assert_called_once()
    asyncio.get_running_loop().remove_signal_handler(signal.SIGTERM)


def test_cancel_on_sigterm_outside_a_task_does_nothing() -> None:
    # Arrange / Act / Assert
    cancel_on_sigterm()
