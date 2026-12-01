---
name: coding-conventions
description: >-
  ALWAYS ACTIVE whenever you write, edit or review TypeScript/React code under `frontend/` or
  Python code under `backend/`, `scripts/` or `main.py` in LaLiga Fantasy Builder. Defines the
  coding standards to follow per language and how they combine with the repo's AGENTS.md rules.
---

# Coding conventions (always active)

Apply these on every code change. If a rule here conflicts with `AGENTS.md`, `AGENTS.md` wins.

## TypeScript (frontend)

Source: [ECC coding-standards](https://github.com/affaan-m/ECC/blob/main/skills/coding-standards/SKILL.md).

- Readability first; KISS, DRY, YAGNI.
- Descriptive names; functions are verb-noun (`fetchMarketData`, `isValidEmail`).
- Immutability: never mutate; use spread, and copy before `sort`.
- Check `response.ok` and throw on failure; run independent awaits with `Promise.all`.
- Explicit interfaces and union types; no `any` in params or return types.
- React: typed function components with a props interface; typed generic hooks
  (`use` prefix); functional state updates (`setX(prev => ...)`); `&&` guards over nested ternaries.
- Comment the why, not the what; JSDoc on public APIs.
- `useMemo`/`useCallback` only for real cost or stable references; `lazy` + `Suspense` for heavy components.
- Tests: Arrange-Act-Assert, names that state the behavior.
- Smells: split functions over ~50 lines, avoid deep nesting (early returns),
  replace magic numbers with named constants.
- Validate external input with schemas at the boundary.
- UI work also follows the `ux-best-practices` skill.

## Python (backend)

Source: [python-coding-standards](https://www.skillsdirectory.com/skills/anubhavg-icpl-python-coding-standards).

- PEP 8/PEP 20, explicit over implicit. snake_case, PascalCase classes, SCREAMING_SNAKE_CASE
  constants, `_private`, booleans as `is_`/`has_`/`can_`/`should_`.
- Annotate every signature; use `X | None`, `collections.abc`, `Protocol`, `TypeAlias`;
  frozen/slots dataclasses for plain data.
- Imports grouped stdlib, third-party, local. f-strings for interpolation.
- Catch specific exceptions (no bare `Exception` in library code); `else`/`finally`;
  custom exception hierarchy; `raise ... from e`; context managers for resources.
- Single-responsibility functions; keyword-only args for clarity; no mutable default arguments.
- Google-style docstrings (Args, Returns, Raises). Prefer composition over inheritance.
- Async: `asyncio.gather` / `TaskGroup` for concurrency, timeouts via `asyncio.wait_for`.
- Validate input at boundaries with Pydantic; secrets as `SecretStr`.
- Structured logging; never log tokens.
- pytest with fixtures and `parametrize`.

Repo specifics that take precedence over the source above: Python 3.14, black + ruff,
lines at most 100 characters, test names `{method}_{state}_{expected}`, coverage gates in
`.pre-commit-config.yaml`.
