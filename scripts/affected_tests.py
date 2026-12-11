#!/usr/bin/env python3
"""Run only the tests affected by a set of changed files (used by pre-commit).

Backend: per service (api, auth, scraping) build the import graph of ``src/`` and ``tests/``,
start from the changed files and run every test that reaches them. A changed data file
(fixture, contract, OpenAPI JSON, config) selects the Python modules whose string literals
name it (by file name, else by a meaningful parent directory), then follows imports.

Frontend (``--frontend``): ``vitest related`` for changed code, plus the test files that
mention a changed data file, then the TypeScript build.

CI still runs the full gated suites. ``PRE_COMMIT_ALL_TESTS=1`` forces the full run here too.
"""

from __future__ import annotations

import argparse
import ast
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVICES = {
    "api": ("src", "tests"),
    "auth": ("src", "tests"),
    "scraping": ("src", "tests", "tests/parser"),
    "observability": ("src", "tests"),
}
FULL_SUITE_FILES = {"pyproject.toml", "uv.lock"}
FRONTEND_CODE = {".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs", ".css"}
FRONTEND_GLOBAL = {
    "package.json",
    "bun.lock",
    "bun.lockb",
    "test-setup.ts",
    "tsconfig.json",
    "tsconfig.node.json",
    "vite.config.ts",
    "vitest.config.ts",
}
GENERIC_DIRS = {
    "backend",
    "api",
    "auth",
    "scraping",
    "observability",
    "src",
    "tests",
    "docs",
    "frontend",
    "fixtures",
}
ALL = "ALL"


def _py_files(directory: Path) -> list[Path]:
    """Python files under a service's ``src`` and ``tests``."""
    found: list[Path] = []
    for sub in ("src", "tests"):
        found += [p for p in (directory / sub).rglob("*.py") if "__pycache__" not in p.parts]
    return sorted(found)


def _is_test(path: Path) -> bool:
    return path.suffix == ".py" and (
        path.name.startswith("test_") or path.name.endswith("_test.py")
    )


class ServiceIndex:
    """Import graph and string literals of one backend service."""

    def __init__(self, directory: Path, roots: tuple[str, ...]) -> None:
        self.directory = directory
        self.files = _py_files(directory)
        self.names: dict[str, set[Path]] = {}
        self.strings: dict[Path, set[str]] = {}
        self.importers: dict[Path, set[Path]] = {}
        for file in self.files:
            for root in roots:
                self._register(file, directory / root)
            self._register(file, directory)  # ``from tests.x import y``
            if "tests" in file.relative_to(directory).parts[:1]:
                self._register(file, file.parent)
        for file in self.files:
            self._index(file)

    def _register(self, file: Path, root: Path) -> None:
        try:
            rel = file.relative_to(root).with_suffix("")
        except ValueError:
            return
        parts = rel.parts[:-1] if rel.name == "__init__" else rel.parts
        if parts:
            self.names.setdefault(".".join(parts), set()).add(file)

    def _link(self, importer: Path, target: Path) -> None:
        if target != importer:
            self.importers.setdefault(target, set()).add(importer)

    def _index(self, file: Path) -> None:
        try:
            tree = ast.parse(file.read_text(encoding="utf-8"))
        except (SyntaxError, UnicodeDecodeError):
            self.strings[file] = set()
            return
        self.strings[file] = {
            n.value
            for n in ast.walk(tree)
            if isinstance(n, ast.Constant) and isinstance(n.value, str)
        }
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    self._link_dotted(file, [alias.name])
            elif isinstance(node, ast.ImportFrom):
                if node.level:
                    self._link_relative(file, node)
                elif node.module:
                    self._link_dotted(
                        file, [node.module] + [f"{node.module}.{a.name}" for a in node.names]
                    )

    def _link_dotted(self, file: Path, candidates: list[str]) -> None:
        for candidate in candidates:
            parts = candidate.split(".")
            for i in range(1, len(parts) + 1):
                for target in self.names.get(".".join(parts[:i]), ()):
                    self._link(file, target)

    def _link_relative(self, file: Path, node: ast.ImportFrom) -> None:
        base = file.parent
        for _ in range(node.level - 1):
            base = base.parent
        module_parts = node.module.split(".") if node.module else []
        targets = [base.joinpath(*module_parts)]
        targets += [base.joinpath(*module_parts, a.name) for a in node.names]
        for target in targets:
            for candidate in (target.with_suffix(".py"), target / "__init__.py"):
                if candidate.exists():
                    self._link(file, candidate)
        # Importing a module also runs every ``__init__`` above it.
        for parent in [base, *base.parents]:
            init = parent / "__init__.py"
            if init.exists() and parent.is_relative_to(self.directory):
                self._link(file, init)

    def mentioning(self, data_file: Path) -> set[Path]:
        """Python files whose string literals name ``data_file`` or a meaningful parent dir."""
        hits = {f for f, s in self.strings.items() if any(data_file.name in v for v in s)}
        if not data_file.is_relative_to(self.directory):
            return hits
        # A consumer may glob the directory instead of naming the file, so add its readers too.
        parents = data_file.relative_to(self.directory).parent.parts
        for name in [p for p in parents[::-1] if p not in GENERIC_DIRS][:1]:
            hits |= {f for f, s in self.strings.items() if any(name in v for v in s)}
        return hits

    def affected_tests(self, seeds: set[Path]) -> list[Path]:
        """Test files that reach any seed through the reverse import graph."""
        seen: set[Path] = set()
        queue = list(seeds)
        while queue:
            file = queue.pop()
            if file in seen:
                continue
            seen.add(file)
            queue += self.importers.get(file, ())
            if file.name == "conftest.py":
                queue += [f for f in self.files if _is_test(f) and f.is_relative_to(file.parent)]
        return sorted(f for f in seen if _is_test(f) and f.is_relative_to(self.directory / "tests"))


def select_backend(
    files: list[Path], root: Path = ROOT, services: dict[str, tuple[str, ...]] = SERVICES
) -> dict[str, list[Path] | str]:
    """Map each service to the test files (or ``ALL``) affected by ``files``."""
    selection: dict[str, list[Path] | str] = {}
    for name, roots in services.items():
        directory = root / "backend" / name
        if not directory.is_dir():
            continue
        index = ServiceIndex(directory, roots)
        seeds: set[Path] = set()
        full = False
        for file in files:
            inside = file.is_relative_to(directory)
            indexed = inside and file.relative_to(directory).parts[0] in {"src", "tests"}
            if inside and file.parent == directory and file.name in FULL_SUITE_FILES:
                full = True
            elif file.suffix == ".py" and indexed:
                seeds.add(file)
            elif file.suffix == ".py" and not inside and (root / "backend") not in file.parents:
                seeds |= index.mentioning(file)  # repo scripts that tests load by path
            elif file.suffix != ".py" or inside:
                found = index.mentioning(file)
                seeds |= found
                if not found and inside and file.suffix != ".md" and file.name != "Dockerfile":
                    full = True  # unindexed file of the service: be safe
        if full:
            selection[name] = ALL
        elif tests := index.affected_tests(seeds):
            selection[name] = tests
    return selection


def _run(command: list[str], cwd: Path = ROOT) -> int:
    print("$", " ".join(command), flush=True)
    return subprocess.call(command, cwd=cwd)


def run_backend(files: list[Path], list_only: bool) -> int:
    """Run pytest for the affected tests of each service."""
    if os.environ.get("PRE_COMMIT_ALL_TESTS") == "1":
        return 0 if list_only else _run(["uv", "run", "poe", "test"])
    selection = select_backend(files)
    if not selection:
        print("No affected backend tests.")
        return 0
    status = 0
    for name, tests in selection.items():
        directory = ROOT / "backend" / name
        targets = ["tests"] if tests == ALL else [str(t.relative_to(directory)) for t in tests]
        print(f"[{name}] {'full suite' if tests == ALL else f'{len(targets)} test file(s)'}")
        if list_only:
            print("\n".join(f"  {t}" for t in targets))
            continue
        code = _run(["uv", "run", "--directory", str(directory), "pytest", "-q", *targets])
        status = status or (0 if code in (0, 5) else code)  # 5: everything deselected
    return status


def _frontend_tests(frontend: Path) -> list[Path]:
    return sorted(
        p for pattern in ("*.test.ts", "*.test.tsx") for p in (frontend / "src").rglob(pattern)
    )


def select_frontend(files: list[Path], root: Path = ROOT) -> tuple[bool, list[str], list[Path]]:
    """Return (run everything, vitest ``related`` inputs, extra test files)."""
    frontend = root / "frontend"
    tests = _frontend_tests(frontend)
    related: list[str] = []
    extra: set[Path] = set()
    texts = {t: t.read_text(encoding="utf-8", errors="ignore") for t in tests}
    for file in files:
        inside = file.is_relative_to(frontend)
        if inside and file.name in FRONTEND_GLOBAL:
            return True, [], []
        if inside and file.suffix in FRONTEND_CODE:
            related.append(str(file.relative_to(frontend)))
            continue
        if inside and file.is_relative_to(frontend / "src"):
            related.append(str(file.relative_to(frontend)))  # json/svg imported by modules
        hits = {t for t, text in texts.items() if file.name in text}
        if not hits and inside:
            names = [
                p for p in file.relative_to(frontend).parent.parts[::-1] if p not in GENERIC_DIRS
            ][:1]
            hits = {t for t, text in texts.items() if any(n in text for n in names)}
        extra |= hits
    return False, related, sorted(extra)


def run_frontend(files: list[Path], list_only: bool) -> int:
    """Run affected vitest files, then the TypeScript build."""
    frontend = ROOT / "frontend"
    if os.environ.get("PRE_COMMIT_ALL_TESTS") == "1":
        everything, related, extra = True, [], []
    else:
        everything, related, extra = select_frontend(files)
    extra_args = [str(t.relative_to(frontend)) for t in extra]
    print(
        "[frontend]",
        "full suite" if everything else f"{len(related)} changed, {len(extra_args)} by data",
    )
    if list_only:
        print("\n".join(f"  {p}" for p in related + extra_args))
        return 0
    if everything:
        code = _run(["bun", "run", "test"], frontend)
    else:
        code = 0
        if related:
            code = _run(
                ["bunx", "vitest", "related", "--run", "--passWithNoTests", *related], frontend
            )
        if not code and extra_args:
            code = _run(["bunx", "vitest", "run", *extra_args], frontend)
    return code or _run(["bun", "run", "build"], frontend)


def main(argv: list[str] | None = None) -> int:
    """CLI entry point."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frontend", action="store_true", help="select vitest tests instead")
    parser.add_argument("--list", action="store_true", help="print the selection, run nothing")
    parser.add_argument("files", nargs="*")
    args = parser.parse_args(argv)
    files = [(Path.cwd() / f).resolve() for f in args.files]
    return (run_frontend if args.frontend else run_backend)(files, args.list)


if __name__ == "__main__":
    sys.exit(main())
