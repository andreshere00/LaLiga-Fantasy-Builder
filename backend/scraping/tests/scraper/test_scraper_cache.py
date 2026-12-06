"""MemoryCache entry and byte budgets."""

import sys
from pathlib import Path

import pytest
from conftest import FakeClock

from fantasy_scraping.scraper.cache import MemoryCache, estimate_size
from fantasy_scraping.scraper.models import LinkedData
from fantasy_scraping.scraper.sanitise import sanitise_html

# ---- Mocks, fixtures & helpers ---- #

FIXTURES = Path(__file__).parents[1] / "parser" / "fixtures" / "futbolfantasy"
MIB = 1024 * 1024


def _page(chars: int, wide: bool = False) -> str:
    """Return a string of ``chars`` characters, four bytes each when ``wide``."""
    return (chr(0x1F7E8) if wide else "") + "a" * (chars - 1 if wide else chars)


@pytest.fixture
def live_page() -> str:
    """Sanitised real FutbolFantasy player sheet."""
    raw = (FIXTURES / "raphinha_laliga_26_27_live.html").read_text(encoding="utf-8")
    return sanitise_html(raw)


# ---- Happy path ---- #


def test_estimate_size_live_page_counts_wide_characters(live_page: str) -> None:
    size = estimate_size(live_page)

    assert size == sys.getsizeof(live_page)
    assert size > 3 * len(live_page)


def test_estimate_size_model_sums_string_fields() -> None:
    from datetime import UTC, datetime

    data = LinkedData(
        player_slugs=("a" * 1000, "b" * 1000), team_slugs=(), fetched_at=datetime.now(UTC)
    )

    assert estimate_size(data) > 2000


def test_set_over_byte_budget_evicts_least_recently_used(clock: FakeClock) -> None:
    page = _page(400_000)
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("a", page, ttl_s=60)
    cache.set("b", page, ttl_s=60)
    cache.get("a")

    cache.set("c", page, ttl_s=60)

    assert cache.get("a") is not None and cache.get("c") is not None
    assert cache.get("b") is None
    assert cache.stats()["bytes"] <= MIB


def test_stats_after_sets_reports_bytes_and_budget(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("a", "x" * 100, ttl_s=60)

    stats = cache.stats()

    assert stats["entries"] == 1
    assert stats["bytes"] == sys.getsizeof("x" * 100)
    assert stats["max_bytes"] == MIB


def test_set_live_pages_default_budget_stays_under_limit(clock: FakeClock, live_page: str) -> None:
    cache = MemoryCache(clock)

    for index in range(512):
        cache.set(f"page:{index}", live_page + str(index), ttl_s=60)

    stats = cache.stats()
    assert stats["bytes"] <= 128 * MIB
    assert stats["entries"] < 512


# ---- Error paths ---- #


def test_set_value_larger_than_budget_is_not_stored(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("small", "x", ttl_s=60)

    cache.set("huge", _page(2 * MIB), ttl_s=60)

    assert cache.get("huge") is None
    assert cache.get("small") is not None


def test_set_oversized_replacement_drops_previous_value(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("k", "old", ttl_s=60)

    cache.set("k", _page(2 * MIB), ttl_s=60)

    assert cache.get("k") is None
    assert cache.stats()["bytes"] == 0


# ---- Edge cases ---- #


def test_set_same_key_replaces_bytes_without_double_counting(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("k", "x" * 1000, ttl_s=60)

    cache.set("k", "y" * 10, ttl_s=60)

    assert cache.stats()["bytes"] == sys.getsizeof("y" * 10)


def test_get_expired_entry_releases_bytes(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("k", "x" * 1000, ttl_s=10)
    clock.now = 11

    cache.get("k")

    assert cache.stats()["bytes"] == 0


def test_delete_matching_releases_bytes(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)
    cache.set("drop:1", "x" * 1000, ttl_s=60)
    cache.set("keep:1", "y", ttl_s=60)

    cache.delete_matching(lambda key: key.startswith("drop:"))

    assert cache.stats()["bytes"] == sys.getsizeof("y")


def test_set_wide_characters_count_four_bytes_each(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_bytes=MIB)

    cache.set("a", _page(300_000, wide=True), ttl_s=60)

    assert cache.get("a") is None


def test_set_entry_limit_still_evicts_small_values(clock: FakeClock) -> None:
    cache = MemoryCache(clock, max_entries=2)
    for key in ("a", "b", "c"):
        cache.set(key, key, ttl_s=60)

    assert cache.get("a") is None
    assert cache.stats()["entries"] == 2
