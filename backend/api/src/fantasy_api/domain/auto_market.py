"""Private values of the auto-market domain; never serialized to the browser."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class WriteGrant:
    """The opaque write delegation Auth issued and the moment it lapses, when reported."""

    grant_id: str
    expires_at: datetime | None
