"""List every traced method and function of a package, for conformance checks.

Each service keeps the list in ``tests/tracing_manifest.json`` and a test compares it with
the code, so tracing a method by accident, or dropping one, fails CI. Regenerate the file
after an intended change::

    uv run python -m fantasy_observability.inventory fantasy_api > tests/tracing_manifest.json
"""

from __future__ import annotations

import importlib
import inspect
import json
import pkgutil
import sys
from collections.abc import Sequence
from types import ModuleType

from fantasy_observability.meta import traced_methods
from fantasy_observability.tracing import is_traced


def _modules(package: str) -> list[ModuleType]:
    """Import a package and all its submodules, sorted by name."""
    root = importlib.import_module(package)
    found = [root]
    paths = getattr(root, "__path__", None)
    if paths is not None:
        for info in pkgutil.walk_packages(paths, prefix=f"{package}."):
            found.append(importlib.import_module(info.name))
    return sorted(found, key=lambda module: module.__name__)


def _module_entries(module: ModuleType) -> dict[str, list[str]]:
    """Traced classes and functions defined in one module."""
    entries: dict[str, list[str]] = {}
    traced_functions = []
    for name, value in vars(module).items():
        if getattr(value, "__module__", None) != module.__name__:
            continue
        if inspect.isclass(value):
            methods = traced_methods(value)
            if methods:
                entries[f"{module.__name__}.{value.__qualname__}"] = sorted(methods)
        elif callable(value) and is_traced(value):
            traced_functions.append(name)
    if traced_functions:
        entries[module.__name__] = sorted(traced_functions)
    return entries


def traced_inventory(package: str) -> dict[str, list[str]]:
    """Map every class or module in ``package`` that traces something to its traced names.

    Classes are keyed ``module.Class`` and list their traced methods, inherited ones included.
    Modules are keyed by name and list their traced module-level functions.

    Args:
        package: Importable package name, such as ``fantasy_api``.

    Returns:
        A sorted, JSON-ready mapping.
    """
    inventory: dict[str, list[str]] = {}
    for module in _modules(package):
        inventory.update(_module_entries(module))
    return dict(sorted(inventory.items()))


def main(argv: Sequence[str] | None = None) -> int:
    """Print the inventory of one package as JSON."""
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        print("usage: python -m fantasy_observability.inventory <package>", file=sys.stderr)
        return 2
    print(json.dumps(traced_inventory(args[0]), indent=2))
    return 0


if __name__ == "__main__":  # pragma: no cover - module entry point
    raise SystemExit(main())
