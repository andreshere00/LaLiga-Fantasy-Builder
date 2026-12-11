"""Traced inventory: every traced class and function of a package, for conformance checks."""

from __future__ import annotations

import json
import sys
import textwrap
from collections.abc import Iterator
from pathlib import Path

import pytest

from fantasy_observability.inventory import main, traced_inventory

# ---- Mocks, fixtures & helpers ---- #


@pytest.fixture
def sample_package(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[str]:
    """Write a throwaway package with traced and untraced code."""
    root = tmp_path / "inventory_sample"
    (root / "inner").mkdir(parents=True)
    (root / "__init__.py").write_text("")
    (root / "inner" / "__init__.py").write_text("")
    (root / "inner" / "work.py").write_text(textwrap.dedent("""
        from fantasy_observability import TracedService, traced


        class Billing(TracedService):
            __traced__ = ("charge",)

            def charge(self) -> None: ...

            def helper(self) -> None: ...


        class Plain:
            def run(self) -> None: ...


        @traced(level="DEBUG")
        def plan() -> None: ...


        def untraced() -> None: ...
        """))
    monkeypatch.syspath_prepend(str(tmp_path))
    yield "inventory_sample"
    for name in [name for name in sys.modules if name.startswith("inventory_sample")]:
        del sys.modules[name]


# ---- Happy path ---- #


def test_traced_inventory_package_lists_traced_classes_and_functions(sample_package: str) -> None:
    # Act
    inventory = traced_inventory(sample_package)

    # Assert
    assert inventory == {
        "inventory_sample.inner.work": ["plan"],
        "inventory_sample.inner.work.Billing": ["charge"],
    }


def test_main_package_prints_json(sample_package: str, capsys: pytest.CaptureFixture[str]) -> None:
    # Act
    code = main([sample_package])

    # Assert
    assert code == 0
    assert json.loads(capsys.readouterr().out)["inventory_sample.inner.work"] == ["plan"]


# ---- Error paths ---- #


def test_main_without_package_prints_usage(capsys: pytest.CaptureFixture[str]) -> None:
    # Act
    code = main([])

    # Assert
    assert code == 2
    assert "usage" in capsys.readouterr().err


# ---- Edge cases ---- #


def test_traced_inventory_single_module_has_no_submodules() -> None:
    # Act
    inventory = traced_inventory("fantasy_observability.http")

    # Assert
    assert inventory == {}
