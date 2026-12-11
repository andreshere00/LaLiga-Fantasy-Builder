"""Opt-in tracing metaclass and the abstract ``Traced`` bases."""

from __future__ import annotations

import inspect
import logging
from abc import ABCMeta
from collections.abc import Callable
from typing import Any

from fantasy_observability.tracing import (
    SPEC_ATTRIBUTE,
    TraceSpec,
    build_spec,
    is_no_trace,
    is_traced,
    wrap,
)

TRACED_ATTRIBUTE = "__traced__"


def _unwrap_descriptor(value: Any) -> tuple[Callable[..., Any] | None, type | None]:
    """Split a class attribute into its function and its descriptor type."""
    if isinstance(value, staticmethod | classmethod):
        return value.__func__, type(value)
    if inspect.isfunction(value):
        return value, None
    return None, None


def _rewrap(func: Callable[..., Any], descriptor: type | None) -> Any:
    """Put a function back in its ``staticmethod`` or ``classmethod``."""
    return descriptor(func) if descriptor is not None else func


def _defaults(cls: type) -> dict[str, Any]:
    """Read the completion level, span kind and layer defaults of a class."""
    return {
        "level": getattr(cls, "__trace_level__", logging.DEBUG),
        "kind": getattr(cls, "__trace_kind__", "internal"),
        "layer": getattr(cls, "__trace_layer__", "app"),
    }


def _bind(spec: TraceSpec, cls: type, owner_defines: bool) -> None:
    """Fill a spec's unset fields from the class defaults."""
    spec.bind(owner=cls.__name__ if not owner_defines else None, **_defaults(cls))


class TracedMeta(ABCMeta):
    """Metaclass that wraps only the methods a class opts in.

    A method is traced when it is decorated with ``@traced`` or named in
    ``__traced__ = ("name", ...)``. Unknown names in ``__traced__`` raise ``TypeError``
    when the class is created. Every other method is left untouched (``cls.m is original``).
    Static and class methods are honoured, and a method is never wrapped twice. The
    signature text is computed once, here.
    """

    def __new__(
        mcls,
        name: str,
        bases: tuple[type, ...],
        namespace: dict[str, Any],
        **kwargs: Any,
    ) -> TracedMeta:
        """Create the class and wrap its opted-in methods.

        Args:
            name: Class name.
            bases: Base classes.
            namespace: Class body.
            **kwargs: Forwarded to ``ABCMeta``.

        Returns:
            The new class.

        Raises:
            TypeError: If ``__traced__`` is not a tuple of names or names a missing,
                non-method or ``no_trace`` attribute.
        """
        cls = super().__new__(mcls, name, bases, namespace, **kwargs)
        for value in namespace.values():
            func, _ = _unwrap_descriptor(value)
            spec = getattr(func, SPEC_ATTRIBUTE, None) if func is not None else None
            if spec is not None:
                _bind(spec, cls, owner_defines=True)
        names = namespace.get(TRACED_ATTRIBUTE, ())
        if isinstance(names, str) or not isinstance(names, tuple | list | frozenset | set):
            raise TypeError(f"{name}.__traced__ must be a tuple of method names")
        for method_name in names:
            mcls._trace_by_name(cls, method_name, namespace)
        return cls

    @staticmethod
    def _trace_by_name(owner: type, method_name: str, namespace: dict[str, Any]) -> None:
        """Wrap one method listed in ``__traced__``."""
        owner_defines = method_name in namespace
        if owner_defines:
            value = namespace[method_name]
        else:
            try:
                value = inspect.getattr_static(owner, method_name)
            except AttributeError:
                value = None
        if value is None:
            raise TypeError(f"{owner.__name__}.__traced__ names unknown method {method_name!r}")
        func, descriptor = _unwrap_descriptor(value)
        if func is None:
            raise TypeError(
                f"{owner.__name__}.__traced__ names {method_name!r}, which is not a method"
            )
        if is_traced(func):
            return
        if is_no_trace(func):
            raise TypeError(
                f"{owner.__name__}.__traced__ names {method_name!r}, which is marked no_trace"
            )
        spec = build_spec(func, name=f"{owner.__name__}.{method_name}")
        _bind(spec, owner, owner_defines=True)
        setattr(owner, method_name, _rewrap(wrap(func, spec), descriptor))


def traced_methods(cls: type) -> frozenset[str]:
    """Return the names of the traced methods a class defines or inherits.

    Conformance tests compare this set with the expected list.

    Args:
        cls: Class to inspect.

    Returns:
        Names whose attribute is a traced wrapper.
    """
    names = set()
    for attribute in dir(cls):
        try:
            value = inspect.getattr_static(cls, attribute)
        except AttributeError:  # pragma: no cover - dir() names are always present
            continue
        func, _ = _unwrap_descriptor(value)
        if func is not None and is_traced(func):
            names.add(attribute)
    return frozenset(names)


class Traced(metaclass=TracedMeta):
    """Abstract base for classes with opt-in tracing (inner layers log at DEBUG)."""

    __slots__ = ()
    __traced__: tuple[str, ...] = ()
    __trace_level__: int = logging.DEBUG
    __trace_kind__: str = "internal"
    __trace_layer__: str = "app"


class TracedService(Traced):
    """Base for application services and use cases (DEBUG completion lines)."""

    __slots__ = ()
    __trace_layer__ = "service"


class TracedRepository(Traced):
    """Base for repositories (DEBUG completion lines; the client span logs at INFO)."""

    __slots__ = ()
    __trace_layer__ = "repository"


class TracedClient(Traced):
    """Base for outbound clients: CLIENT spans and INFO completion lines."""

    __slots__ = ()
    __trace_level__ = logging.INFO
    __trace_kind__ = "client"
    __trace_layer__ = "client"


class TracedWorker(Traced):
    """Base for workers and jobs: INFO completion lines per tick or job."""

    __slots__ = ()
    __trace_level__ = logging.INFO
    __trace_layer__ = "worker"
