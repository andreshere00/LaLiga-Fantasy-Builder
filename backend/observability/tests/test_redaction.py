# ---- Mocks, fixtures & helpers ---- #

from __future__ import annotations

import logging

import pytest

from fantasy_observability.redaction import REDACTED, RedactionFilter, redact_text, redact_value

_JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJlLXZhbHVl"


def _record(msg: str, *args: object) -> logging.LogRecord:
    return logging.LogRecord("t", logging.INFO, __file__, 1, msg, args or None, None)


# ---- Happy path ---- #


@pytest.mark.parametrize(
    "key", ["Authorization", "refresh_token", "code_verifier", "X-Service-Token"]
)
def test_redact_value_sensitive_key_is_masked(key: str) -> None:
    # Arrange / Act / Assert
    assert redact_value(key, "secret-value") == REDACTED


def test_redact_value_plain_key_is_kept() -> None:
    # Arrange / Act / Assert
    assert redact_value("accept", "application/json") == "application/json"


@pytest.mark.parametrize(
    ("text", "leaked"),
    [
        ("calling with Bearer abc.def-ghi", "abc.def-ghi"),
        (f"token {_JWT} expired", _JWT),
        ("access_token=xyz123&x=1", "xyz123"),
        ('password: "hunter2"', "hunter2"),
        ("X-Service-Token: s3cr3t", "s3cr3t"),
    ],
)
def test_redact_text_secret_is_masked(text: str, leaked: str) -> None:
    # Arrange / Act
    redacted = redact_text(text)

    # Assert
    assert leaked not in redacted
    assert REDACTED in redacted


def test_redaction_filter_formatted_args_are_masked() -> None:
    # Arrange
    record = _record("header %s", "Bearer topsecret")

    # Act
    kept = RedactionFilter().filter(record)

    # Assert
    assert kept is True
    assert record.getMessage() == f"header Bearer {REDACTED}"


# ---- Edge cases ---- #


def test_redact_text_empty_is_unchanged() -> None:
    # Arrange / Act / Assert
    assert redact_text("") == ""


def test_redaction_filter_bad_format_args_keeps_raw_message() -> None:
    # Arrange
    record = _record("value %d", "not-a-number")

    # Act
    RedactionFilter().filter(record)

    # Assert
    assert record.getMessage() == "value %d"


def test_redact_text_bearer_route_with_status_is_kept() -> None:
    # Arrange
    line = "GET /internal/laliga/bearer 200"

    # Act / Assert
    assert redact_text(line) == line
    assert redact_text("Bearer 200abc") == f"Bearer {REDACTED}"
