"""Private worker that executes the market writes users armed in auto-market rules."""

import asyncio
import contextlib
import logging
from typing import Any

from fantasy_observability import TracedWorker, flush, shutdown

from fantasy_api.api.deps import build_container
from fantasy_api.config import Settings
from fantasy_api.observability import cancel_on_sigterm, configure_worker

logger = logging.getLogger(__name__)
SERVICE = "auto-market-worker"


class AutoMarketTick(TracedWorker):
    """One pass over due leagues: a root span and one INFO completion line per tick.

    Args:
        service: Auto-market service that owns the repository.
        executor: Executor that evaluates one owner and league.
    """

    __traced__ = ("tick",)

    def __init__(self, service: Any, executor: Any) -> None:
        self._service = service
        self._executor = executor
        self._semaphore = asyncio.Semaphore(2)

    async def tick(self) -> int:
        """Evaluate every due league, at most two at a time.

        Returns:
            How many leagues were due.
        """
        work = await self._service.repository.due()
        await asyncio.gather(*(self._evaluate(owner, league) for owner, league in work))
        logger.info("auto_market_tick due=%s", len(work))
        return len(work)

    async def _evaluate(self, owner: str, league: str) -> None:
        """Run one league pass; a crash is logged by type and never stops the tick."""
        async with self._semaphore:
            try:
                await self._executor.evaluate(owner, league)
            except Exception as exc:
                # Never serialize exceptions carrying provider or connection secrets: type only.
                logger.error(
                    "auto_market_pass_crashed league=%s error=%s", league, type(exc).__name__
                )


async def run_worker() -> None:
    """Run bounded passes independently of browser sessions."""
    container = build_container()
    service = container.auto_market_service
    executor = container.auto_market_executor
    assert service is not None and executor is not None
    ticks = AutoMarketTick(service, executor)
    cancel_on_sigterm()

    try:
        if not container.settings.auto_market_service_token:
            raise RuntimeError("AUTO_MARKET_SERVICE_TOKEN is required for the worker")
        await service.repository.start()
        while True:
            await ticks.tick()
            await asyncio.sleep(30)
    finally:
        await container.aclose()
        flush()


def main() -> None:
    """Start the standalone worker; write grants and database configuration are required."""
    configure_worker(Settings(), SERVICE)
    try:
        with contextlib.suppress(asyncio.CancelledError):
            asyncio.run(run_worker())
    finally:
        shutdown()
