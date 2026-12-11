"""Conformance: the traced methods and functions in fantasy_scraping match tracing_manifest.json."""

from __future__ import annotations

import json
from pathlib import Path

from fantasy_observability.inventory import traced_inventory

# ---- Mocks, fixtures & helpers ---- #

MANIFEST = Path(__file__).with_name("tracing_manifest.json")
REGENERATE = (
    "If the change is intended, regenerate the manifest from backend/scraping:\n"
    "  uv run python -m fantasy_observability.inventory fantasy_scraping > tests/tracing_manifest.json"
)

# ---- Happy path ---- #


def test_traced_inventory_package_matches_manifest() -> None:
    # Arrange
    expected = json.loads(MANIFEST.read_text())

    # Act
    actual = traced_inventory("fantasy_scraping")

    # Assert
    added = {key: names for key, names in actual.items() if expected.get(key) != names}
    removed = {key: names for key, names in expected.items() if actual.get(key) != names}
    assert actual == expected, f"traced now: {added}\nlisted: {removed}\n{REGENERATE}"
