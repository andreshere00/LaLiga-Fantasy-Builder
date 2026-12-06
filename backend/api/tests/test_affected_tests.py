"""The pre-commit selector must pick every test a changed file can affect."""

# ---- Mocks, fixtures & helpers ---- #

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
_spec = importlib.util.spec_from_file_location("affected_tests", ROOT / "scripts/affected_tests.py")
affected = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(affected)


def write(path: Path, text: str = "") -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    return path


@pytest.fixture
def service(tmp_path: Path) -> Path:
    """A tiny service: pkg.core <- pkg.api (relative import) <- tests, plus a helper."""
    base = tmp_path / "backend" / "svc"
    write(base / "src/pkg/__init__.py")
    write(base / "src/pkg/core.py", "VALUE = 1\n")
    write(base / "src/pkg/api.py", "from . import core\n")
    write(base / "src/pkg/lonely.py")
    write(base / "tests/helper.py", "X = 1\n")
    write(base / "tests/test_core.py", "from pkg.core import VALUE\n")
    write(base / "tests/test_api.py", "import pkg.api\nimport helper\n")
    write(base / "tests/test_lonely.py", "import pkg.lonely\n")
    write(base / "tests/test_uses_tests.py", "from tests.test_core import VALUE\n")
    write(base / "scripts/tool.py")
    write(base / "tests/test_data.py", 'NAME = "payload.json"\n')
    write(base / "tests/sub/conftest.py")
    write(base / "tests/sub/test_sub.py")
    write(base / "tests/fixtures/payload.json", "{}")
    write(base / "tests/golden/unreferenced.txt", "x")
    write(base / "tests/fixtures/pages/a.html", "x")
    write(base / "tests/test_glob.py", 'DIR = "pages"\n')
    write(base / "pyproject.toml")
    return tmp_path


def select(root: Path, *changed: str) -> dict:
    files = [root / c for c in changed]
    result = affected.select_backend(files, root, {"svc": ("src", "tests")})
    return {k: v if v == "ALL" else sorted(p.name for p in v) for k, v in result.items()}


# ---- Happy path ---- #


def test_select_backend_changed_source_returns_direct_and_transitive_tests(service):
    assert select(service, "backend/svc/src/pkg/core.py") == {
        "svc": ["test_api.py", "test_core.py", "test_uses_tests.py"]
    }


def test_select_backend_changed_relative_importer_returns_its_tests_only(service):
    assert select(service, "backend/svc/src/pkg/api.py") == {"svc": ["test_api.py"]}


def test_select_backend_changed_test_returns_that_test(service):
    assert select(service, "backend/svc/tests/test_core.py") == {
        "svc": ["test_core.py", "test_uses_tests.py"]
    }


def test_select_backend_changed_helper_returns_importing_tests(service):
    assert select(service, "backend/svc/tests/helper.py") == {"svc": ["test_api.py"]}


def test_select_backend_changed_conftest_returns_subtree_tests(service):
    assert select(service, "backend/svc/tests/sub/conftest.py") == {"svc": ["test_sub.py"]}


def test_select_backend_changed_fixture_returns_tests_naming_it(service):
    assert select(service, "backend/svc/tests/fixtures/payload.json") == {"svc": ["test_data.py"]}


def test_select_backend_file_outside_service_matches_by_basename(service):
    write(service / "contracts/payload.json", "{}")
    assert select(service, "contracts/payload.json") == {"svc": ["test_data.py"]}


def test_select_backend_changed_package_init_returns_all_importers(service):
    assert select(service, "backend/svc/src/pkg/__init__.py") == {
        "svc": ["test_api.py", "test_core.py", "test_lonely.py", "test_uses_tests.py"]
    }


def test_select_backend_repo_script_named_by_a_test_returns_that_test(service):
    write(service / "scripts/runner.py")
    write(service / "backend/svc/tests/test_runner.py", 'P = "scripts/runner.py"')
    assert select(service, "scripts/runner.py") == {"svc": ["test_runner.py"]}


def test_select_backend_fixture_in_globbed_directory_returns_directory_readers(service):
    assert select(service, "backend/svc/tests/fixtures/pages/a.html") == {"svc": ["test_glob.py"]}


def test_run_backend_selected_tests_runs_pytest_per_service(monkeypatch):
    calls = []
    monkeypatch.delenv("PRE_COMMIT_ALL_TESTS", raising=False)
    selected = {"api": [affected.ROOT / "backend/api/tests/t.py"]}
    monkeypatch.setattr(affected, "select_backend", lambda files: selected)
    monkeypatch.setattr(affected, "_run", lambda cmd, cwd=affected.ROOT: calls.append(cmd) or 0)
    assert affected.run_backend([], False) == 0
    assert calls[0][-1] == "tests/t.py" and "pytest" in calls[0]


def test_run_backend_list_only_runs_nothing(monkeypatch):
    monkeypatch.delenv("PRE_COMMIT_ALL_TESTS", raising=False)
    monkeypatch.setattr(affected, "select_backend", lambda files: {"api": "ALL"})
    monkeypatch.setattr(affected, "_run", lambda *a, **k: pytest.fail("must not run"))
    assert affected.run_backend([], True) == 0


def test_run_backend_env_override_runs_full_suite(monkeypatch):
    calls = []
    monkeypatch.setenv("PRE_COMMIT_ALL_TESTS", "1")
    monkeypatch.setattr(affected, "_run", lambda cmd, cwd=affected.ROOT: calls.append(cmd) or 0)
    assert affected.run_backend([], False) == 0
    assert calls == [["uv", "run", "poe", "test"]]


# ---- Error paths ---- #


def test_run_backend_failing_service_returns_its_exit_code(monkeypatch):
    monkeypatch.delenv("PRE_COMMIT_ALL_TESTS", raising=False)
    monkeypatch.setattr(affected, "select_backend", lambda files: {"api": "ALL", "auth": "ALL"})
    codes = iter([1, 0])
    monkeypatch.setattr(affected, "_run", lambda cmd, cwd=affected.ROOT: next(codes))
    assert affected.run_backend([], False) == 1


def test_run_backend_all_deselected_exit_code_5_is_success(monkeypatch):
    monkeypatch.delenv("PRE_COMMIT_ALL_TESTS", raising=False)
    monkeypatch.setattr(affected, "select_backend", lambda files: {"api": "ALL"})
    monkeypatch.setattr(affected, "_run", lambda cmd, cwd=affected.ROOT: 5)
    assert affected.run_backend([], False) == 0


def test_select_backend_unindexed_service_file_returns_full_suite(service):
    assert select(service, "backend/svc/scripts/tool.py") == {"svc": "ALL"}


def test_select_backend_pyproject_change_returns_full_suite(service):
    assert select(service, "backend/svc/pyproject.toml") == {"svc": "ALL"}


def test_select_backend_unreferenced_data_in_tests_returns_full_suite(service):
    assert select(service, "backend/svc/tests/golden/unreferenced.txt") == {"svc": "ALL"}


# ---- Edge cases ---- #


def test_select_backend_unrelated_file_returns_nothing(service):
    write(service / "docs/notes.md")
    assert select(service, "docs/notes.md") == {}


def test_select_backend_source_without_tests_returns_nothing(service):
    write(service / "backend/svc/src/pkg/orphan.py")
    assert select(service, "backend/svc/src/pkg/orphan.py") == {}


def test_select_frontend_global_config_returns_everything(tmp_path):
    write(tmp_path / "frontend/package.json")
    everything, related, extra = affected.select_frontend(
        [tmp_path / "frontend/package.json"], tmp_path
    )
    assert everything and not related and not extra


def test_select_frontend_src_json_is_passed_to_related(tmp_path):
    write(tmp_path / "frontend/src/en.json")
    _, related, _ = affected.select_frontend([tmp_path / "frontend/src/en.json"], tmp_path)
    assert related == ["src/en.json"]


def test_select_frontend_code_and_data_split_related_and_extra(tmp_path):
    write(tmp_path / "frontend/src/a.ts")
    write(tmp_path / "frontend/src/a.test.ts", 'read("../contracts/data.json")')
    write(tmp_path / "contracts/data.json")
    everything, related, extra = affected.select_frontend(
        [tmp_path / "frontend/src/a.ts", tmp_path / "contracts/data.json"], tmp_path
    )
    assert (everything, related, [p.name for p in extra]) == (False, ["src/a.ts"], ["a.test.ts"])
