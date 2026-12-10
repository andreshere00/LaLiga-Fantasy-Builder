"""Parser spans: page parse and extractor families only, DEBUG level, no page content."""

from __future__ import annotations

import json
import logging
from typing import Any

from support import page

from fantasy_scraping.parser.service import ParserService

# ---- Mocks, fixtures & helpers ---- #

SERVICE = ParserService()
MAX_SPANS = 25  # 21 today: 2 page spans and 19 extractor families
PAGE = "raphinha_laliga_26_27.html"
CONTENT = ("Raphinha", "Barcelona", "<div", "FutbolFantasy")


def _span_text(spans: list[Any]) -> str:
    """Serialise names, attributes and events of every span."""
    return json.dumps(
        [
            {
                "name": span.name,
                "attributes": dict(span.attributes or {}),
                "events": [dict(event.attributes or {}) for event in span.events],
            }
            for span in spans
        ],
        default=str,
    )


# ---- Happy path ---- #


def test_parse_fixture_page_spans_are_bounded_and_nested(span_exporter: Any) -> None:
    # Act
    SERVICE.parse(page(PAGE))

    # Assert
    spans = span_exporter.get_finished_spans()
    names = [span.name for span in spans]
    assert len(spans) <= MAX_SPANS
    assert "ParserService.parse" in names
    assert "ParserService.parse_futbolfantasy" in names
    assert "extract_matches" in names
    roots = [span for span in spans if span.parent is None]
    assert [span.name for span in roots] == ["ParserService.parse"]
    assert {span.attributes["layer"] for span in spans} == {"parser"}


def test_parse_fixture_page_logs_nothing_at_info(span_exporter: Any, pipe_logs: Any) -> None:
    # Act
    SERVICE.parse(page(PAGE))

    # Assert
    assert pipe_logs.at("INFO") == []


# ---- Edge cases ---- #


def test_parse_fixture_page_spans_and_debug_lines_carry_no_page_content(
    span_exporter: Any, pipe_logs: Any
) -> None:
    # Arrange
    logging.getLogger().setLevel(logging.DEBUG)

    # Act
    SERVICE.parse(page(PAGE))

    # Assert
    text = _span_text(span_exporter.get_finished_spans()) + pipe_logs.text
    assert "extract_matches" in pipe_logs.text
    for fragment in CONTENT:
        assert fragment not in text
