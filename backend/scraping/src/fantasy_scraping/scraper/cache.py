"""In-memory TTL cache with a stale window and key builders."""

import sys
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import BaseModel

from fantasy_scraping.scraper.clock import Clock

KEY_PREFIX: str = "fantasy:scrape:v1:"
MAX_ENTRIES: int = 512
MAX_BYTES: int = 128 * 1024 * 1024


def page_key(kind: str, *parts: str) -> str:
    """Build a cache key from validated parts."""
    return KEY_PREFIX + ":".join(("page", kind, *parts))


def route_key(season: str, who: str, team: str | None, *, full_name: str | None = None) -> str:
    """Build a route cache key."""
    identity = f"{who}:{full_name}" if full_name else who
    return f"{KEY_PREFIX}route:{season}:{identity}:{team or '-'}"


INDEX_KEY: str = f"{KEY_PREFIX}index:futbolfantasy"


def estimate_size(value: Any) -> int:
    """Estimate a cached value's memory in bytes from its strings and containers.

    ``sys.getsizeof`` is used rather than ``len`` because CPython stores a string with
    one emoji at four bytes per character: a 175k-character page then takes 700 KB.
    Models, tuples and lists are walked; other objects count their shallow size.
    """
    if isinstance(value, str | bytes):
        return sys.getsizeof(value)
    if isinstance(value, tuple | list):
        return sys.getsizeof(value) + sum(estimate_size(item) for item in value)
    if isinstance(value, BaseModel):
        fields = type(value).model_fields
        return sys.getsizeof(value) + sum(estimate_size(getattr(value, n)) for n in fields)
    return sys.getsizeof(value)


@dataclass(frozen=True, slots=True)
class CacheHit:
    """A cached value and whether it is still inside its fresh window."""

    value: Any
    fresh: bool


class PageCache(Protocol):
    """Cache contract; tests inject a double."""

    def get(self, key: str) -> CacheHit | None:
        """Return a fresh or stale hit, or None."""
        ...

    def set(self, key: str, value: Any, ttl_s: float, stale_s: float = 0) -> None:
        """Store a value."""
        ...

    def delete_matching(self, predicate: Callable[[str], bool]) -> int:
        """Delete keys for which ``predicate`` is true and return how many."""
        ...

    def stats(self) -> dict[str, int]:
        """Return entry count, byte usage and hit/miss counters."""
        ...


class MemoryCache:
    """LRU cache bounded by entry count and by estimated bytes."""

    def __init__(
        self, clock: Clock, max_entries: int = MAX_ENTRIES, max_bytes: int = MAX_BYTES
    ) -> None:
        """Create an empty cache.

        Args:
            clock: Time source for expiry.
            max_entries: Entries kept before the least recently used is evicted.
            max_bytes: Estimated bytes kept before the least recently used is evicted.
                A single value larger than this is not stored.
        """
        self._clock: Clock = clock
        self._max: int = max_entries
        self._max_bytes: int = max_bytes
        self._items: OrderedDict[str, tuple[Any, float, float, int]] = OrderedDict()
        self._bytes: int = 0
        self._hits: int = 0
        self._misses: int = 0

    def get(self, key: str) -> CacheHit | None:
        """Return a hit, marking staleness, or None once fully expired."""
        item = self._items.get(key)
        now = self._clock.monotonic()
        if item is not None and now >= item[2]:
            self._remove(key)
            item = None
        if item is None:
            self._misses += 1
            return None
        value, fresh_until, _, _ = item
        self._hits += 1
        self._items.move_to_end(key)
        return CacheHit(value, now < fresh_until)

    def set(self, key: str, value: Any, ttl_s: float, stale_s: float = 0) -> None:
        """Store a value fresh for ``ttl_s`` and usable as stale for ``stale_s`` more."""
        size = estimate_size(value)
        self._remove(key)
        if size > self._max_bytes:
            return
        now = self._clock.monotonic()
        self._items[key] = (value, now + ttl_s, now + ttl_s + stale_s, size)
        self._bytes += size
        while len(self._items) > self._max or self._bytes > self._max_bytes:
            self._remove(next(iter(self._items)))

    def delete_matching(self, predicate: Callable[[str], bool]) -> int:
        """Delete matching keys and return the count."""
        doomed = [k for k in self._items if predicate(k)]
        for key in doomed:
            self._remove(key)
        return len(doomed)

    def stats(self) -> dict[str, int]:
        """Return entry count, byte usage and hit/miss counters."""
        return {
            "entries": len(self._items),
            "bytes": self._bytes,
            "max_bytes": self._max_bytes,
            "hits": self._hits,
            "misses": self._misses,
        }

    def _remove(self, key: str) -> None:
        """Drop one key, if present, and release its bytes."""
        item = self._items.pop(key, None)
        if item is not None:
            self._bytes -= item[3]
