# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fantasy_observability import bootstrap
from fantasy_observability.runtime import RUNTIME

pytest_plugins = ["fantasy_observability.testing"]


@pytest.fixture(autouse=True)
def _reset_observability(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Keep export off whatever ``.env`` says, and undo the bootstrap after each test."""
    monkeypatch.setenv("OTEL_ENABLED", "false")
    yield
    bootstrap.shutdown()
    RUNTIME.trace_methods = True
    RUNTIME.trace_signatures = True
    RUNTIME.attribute_limit = 256
