"""Per-request correlation id, held in a context variable.

A :class:`~contextvars.ContextVar` rather than thread-local storage, so the
value survives into async code when the Telegram bot arrives in Slice 6.
"""

from __future__ import annotations

import uuid
from contextvars import ContextVar

__all__ = ["bind_correlation_id", "get_correlation_id", "new_correlation_id", "reset"]

_correlation_id: ContextVar[str] = ContextVar("correlation_id", default="-")


def get_correlation_id() -> str:
    """The current correlation id, or ``"-"`` outside a request."""
    return _correlation_id.get()


def bind_correlation_id(value: str) -> object:
    """Bind ``value`` for this context. Returns a token for :func:`reset`."""
    return _correlation_id.set(value)


def new_correlation_id() -> str:
    return str(uuid.uuid4())


def reset(token: object) -> None:
    """Restore the previous value bound before ``token`` was issued."""
    _correlation_id.reset(token)  # type: ignore[arg-type]
