"""Private read-only worker for persisted scouting watches."""

import asyncio
import contextlib
import logging
from typing import Any

from fantasy_observability import TracedWorker, flush, shutdown

from fantasy_api.api.deps import build_container
from fantasy_api.config import Settings
from fantasy_api.observability import cancel_on_sigterm, configure_worker

logger = logging.getLogger(__name__)
SERVICE = "scouting-worker"


class ScoutingTick(TracedWorker):
    """One monitoring pass: a root span and one INFO completion line per tick.

    Args:
        service: Scouting service that owns the repository.
    """

    __traced__ = ("tick",)

    def __init__(self, service: Any) -> None:
        self._service = service
        self._semaphore = asyncio.Semaphore(2)

    async def tick(self) -> int:
        """Evaluate every due league, at most two at a time.

        Returns:
            How many leagues were due.
        """
        work = await self._service.repository.due()
        await asyncio.gather(*(self._evaluate(owner, league) for owner, league in work))
        logger.info(
            "scouting_tick due=%s metrics=%s", len(work), await self._service.repository.metrics()
        )
        return len(work)

    async def _evaluate(self, owner: str, league: str) -> None:
        """Run one league pass; a failure is logged without the exception."""
        async with self._semaphore:
            try:
                await self._service.evaluate(owner, league)
            except Exception:
                # Never serialize exceptions carrying provider or connection secrets.
                logger.error("scouting_pass_failed")


async def run_worker() -> None:
    """Run bounded monitoring independently of browser sessions."""
    container = build_container()
    service = container.scouting_service
    assert service is not None
    ticks = ScoutingTick(service)
    cancel_on_sigterm()

    try:
        if not container.settings.scouting_service_token:
            raise RuntimeError("SCOUTING_SERVICE_TOKEN is required for the worker")
        await service.repository.start()
        while True:
            await ticks.tick()
            await asyncio.sleep(60)
    finally:
        await container.aclose()
        flush()


def main() -> None:
    """Start the standalone worker; grants and database configuration are required."""
    configure_worker(Settings(), SERVICE)
    try:
        with contextlib.suppress(asyncio.CancelledError):
            asyncio.run(run_worker())
    finally:
        shutdown()
