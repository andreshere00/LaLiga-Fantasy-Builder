"""Masking of secrets in log values and messages."""

from __future__ import annotations

import logging
import re

REDACTED = "[REDACTED]"

_REDACT_KEYS = re.compile(
    r"(authorization|access_token|id_token|refresh_token|code|secret|password|"
    r"client_secret|code_verifier|service[-_]token|cookie)",
    re.IGNORECASE,
)
# A bare number after "bearer" is a status code (``GET /laliga/bearer 200``), not a token.
_BEARER = re.compile(r"(?i)\bbearer\s+(?![0-9]+\b)[A-Za-z0-9._~+/=-]+")
_JWT = re.compile(r"\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*")
_KEY_VALUE = re.compile(
    r"(?i)\b(authorization|access_token|id_token|refresh_token|client_secret|code_verifier|"
    r"password|secret|x-service-token|service_token)(\s*[=:]\s*)(\"[^\"]*\"|'[^']*'|[^\s,;&]+)"
)


def redact_value(key: str, value: str) -> str:
    """Redact a header or query value whose name looks sensitive.

    Args:
        key: Field name.
        value: Field value.

    Returns:
        The original value, or ``[REDACTED]``.
    """
    if _REDACT_KEYS.search(key):
        return REDACTED
    return value


def redact_text(text: str) -> str:
    """Mask bearer tokens, JWT-shaped strings and ``secret=value`` pairs in free text.

    Args:
        text: Message text.

    Returns:
        Text with every match replaced by ``[REDACTED]``.
    """
    if not text:
        return text
    text = _BEARER.sub(f"Bearer {REDACTED}", text)
    text = _JWT.sub(REDACTED, text)
    return _KEY_VALUE.sub(lambda match: f"{match.group(1)}{match.group(2)}{REDACTED}", text)


class RedactionFilter(logging.Filter):
    """Safety net that masks secrets in the rendered message of every record.

    It is not the plan: callers must still never log tokens. It only catches mistakes.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        """Replace the record message with its redacted rendering.

        Args:
            record: Log record.

        Returns:
            Always ``True``.
        """
        try:
            message = record.getMessage()
        except TypeError, ValueError:
            message = str(record.msg)
        redacted = redact_text(message)
        if redacted != message or record.args:
            record.msg = redacted
            record.args = None
        return True
