"""Pipe-separated and JSON log formatters with per-field caps."""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from fantasy_observability.runtime import truncate_left, truncate_right
from fantasy_observability.settings import ObservabilitySettings

EMPTY = "-"
# Structured extras copied into JSON lines when a record carries them.
EXTRA_FIELDS = (
    "event",
    "detail",
    "layer",
    "outcome",
    "http_method",
    "http_route",
    "http_status",
    "rule_id",
    "action",
    "claim",
    "count",
)
_PATH_ANCHORS = ("/site-packages/", "/backend/", "/src/")


@dataclass(frozen=True, slots=True)
class LineLimits:
    """Maximum length of each field and of the whole line.

    Attributes:
        path: Relative file path field.
        method: Method or function field.
        message: Message field.
        line: Whole rendered line, applied last.
    """

    path: int = 60
    method: int = 60
    message: int = 200
    line: int = 400

    @classmethod
    def from_settings(cls, settings: ObservabilitySettings) -> LineLimits:
        """Build the limits from settings.

        Args:
            settings: Observability settings.

        Returns:
            The configured limits.
        """
        return cls(
            path=settings.log_max_path_chars,
            method=settings.log_max_method_chars,
            message=settings.log_max_message_chars,
            line=settings.log_max_line_chars,
        )


@lru_cache(maxsize=1024)
def dotted_path(pathname: str) -> str:
    """Turn an absolute source path into a repo-relative dotted path.

    ``/repo/backend/api/src/fantasy_api/main.py`` becomes
    ``backend.api.src.fantasy_api.main.py``; an installed module keeps the part after
    ``site-packages``.

    Args:
        pathname: ``LogRecord.pathname``.

    Returns:
        Dotted relative path ending in the file name.
    """
    normalised = pathname.replace(os.sep, "/")
    relative = None
    for anchor in _PATH_ANCHORS:
        index = normalised.rfind(anchor) if anchor == "/site-packages/" else normalised.find(anchor)
        if index != -1:
            start = index + len(anchor)
            if anchor == "/backend/":
                start = index + 1
            relative = normalised[start:]
            break
    if relative is None:
        cwd = os.getcwd().replace(os.sep, "/").rstrip("/") + "/"
        relative = normalised.removeprefix(cwd)
    relative = relative.lstrip("/")
    stem, dot, extension = relative.rpartition(".")
    if not dot or "/" in extension:
        return relative.replace("/", ".")
    return f"{stem.replace('/', '.')}.{extension}"


def single_line(text: str) -> str:
    """Escape the field separator and line breaks so a message stays on one line.

    Args:
        text: Message text.

    Returns:
        Escaped text.
    """
    return text.replace("\\", "\\\\").replace("|", "\\|").replace("\r", "\\r").replace("\n", "\\n")


def format_latency(record: logging.LogRecord) -> str:
    """Render ``latency_ms`` as ``12.34 ms``, or ``-`` when the record has none."""
    latency = getattr(record, "latency_ms", None)
    if latency is None:
        return EMPTY
    return f"{float(latency):.2f} ms"


def _message(record: logging.LogRecord) -> str:
    """Render the record message plus the exception type, never its text."""
    try:
        message = record.getMessage()
    except TypeError, ValueError:
        message = str(record.msg)
    if record.exc_info and record.exc_info[0] is not None:
        message = f"{message} [{record.exc_info[0].__name__}]"
    return message


def _timestamp(record: logging.LogRecord) -> tuple[str, str]:
    """Return the UTC ``HH:MM:SS.mmm`` time and ``YYYY-MM-DD`` date of a record."""
    created = datetime.fromtimestamp(record.created, tz=UTC)
    return f"{created:%H:%M:%S}.{created.microsecond // 1000:03d}", f"{created:%Y-%m-%d}"


def _method(record: logging.LogRecord) -> str:
    """Return the method field, falling back to the record function name."""
    return getattr(record, "method_or_function", None) or record.funcName or EMPTY


class PipeFormatter(logging.Formatter):
    """Render ``time | date | path | method | level | message | latency``."""

    def __init__(self, limits: LineLimits | None = None) -> None:
        """Create the formatter.

        Args:
            limits: Field and line caps; defaults apply when omitted.
        """
        super().__init__()
        self.limits = limits or LineLimits()

    def format(self, record: logging.LogRecord) -> str:
        """Format one record as a capped pipe-separated line.

        Args:
            record: Log record.

        Returns:
            The rendered line.
        """
        limits = self.limits
        time_text, date_text = _timestamp(record)
        fields = (
            time_text,
            date_text,
            truncate_left(dotted_path(record.pathname), limits.path),
            truncate_right(single_line(_method(record)), limits.method),
            record.levelname,
            truncate_right(single_line(_message(record)), limits.message),
            format_latency(record),
        )
        return truncate_right(" | ".join(fields), limits.line)


class JsonFormatter(logging.Formatter):
    """Render one JSON object per line with the same fields and caps as the pipe format."""

    def __init__(self, limits: LineLimits | None = None) -> None:
        """Create the formatter.

        Args:
            limits: Field and line caps; defaults apply when omitted.
        """
        super().__init__()
        self.limits = limits or LineLimits()

    def format(self, record: logging.LogRecord) -> str:
        """Format one record as a capped JSON line.

        Args:
            record: Log record.

        Returns:
            The rendered JSON line.
        """
        limits = self.limits
        time_text, date_text = _timestamp(record)
        latency = getattr(record, "latency_ms", None)
        payload: dict[str, Any] = {
            "time": time_text,
            "date": date_text,
            "path": truncate_left(dotted_path(record.pathname), limits.path),
            "method": truncate_right(_method(record), limits.method),
            "level": record.levelname,
            "logger": truncate_right(record.name, limits.path),
            "message": truncate_right(_message(record), limits.message),
            "latency_ms": None if latency is None else round(float(latency), 2),
        }
        for key in ("trace_id", "span_id", "request_id"):
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = value
        for key in EXTRA_FIELDS:
            value = getattr(record, key, None)
            if value is not None:
                payload[key] = (
                    value
                    if isinstance(value, bool | int | float)
                    else truncate_right(str(value), limits.message)
                )
        line = json.dumps(payload, ensure_ascii=False, default=str)
        if len(line) <= limits.line:
            return line
        for key in EXTRA_FIELDS:
            payload.pop(key, None)
        line = json.dumps(payload, ensure_ascii=False, default=str)
        overflow = len(line) - limits.line
        if overflow > 0:
            message = payload["message"]
            payload["message"] = truncate_right(message, max(len(message) - overflow, 1))
            line = json.dumps(payload, ensure_ascii=False, default=str)
        return line
