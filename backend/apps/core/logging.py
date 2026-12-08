"""Logging conventions.

One line of JSON per record, so a log drain can index it without a grok
pattern, and every line carries the request's correlation id.

The convention for application code is to pass structure, not prose::

    logger.info("stock.movement.posted", extra={"ingredient_id": 42, "delta_base": "-250.000"})

Anything in ``extra`` lands in the JSON object alongside the standard fields.
Never log a secret, a password, a token or a full request body.
"""

from __future__ import annotations

import datetime as dt
import json
import logging
from typing import Any, Final

from apps.core.correlation import get_correlation_id

__all__ = ["CorrelationIdFilter", "JsonFormatter"]

# LogRecord attributes that are structural, not payload. Anything else a caller
# puts in `extra` is merged into the JSON object.
_RESERVED: Final[frozenset[str]] = frozenset(
    {
        "args",
        "asctime",
        "created",
        "correlation_id",
        "exc_info",
        "exc_text",
        "filename",
        "funcName",
        "levelname",
        "levelno",
        "lineno",
        "module",
        "msecs",
        "message",
        "msg",
        "name",
        "pathname",
        "process",
        "processName",
        "relativeCreated",
        "stack_info",
        "taskName",
        "thread",
        "threadName",
    }
)

# Field names whose values are replaced before they can reach a log drain.
_REDACT: Final[frozenset[str]] = frozenset(
    {
        "password",
        "token",
        "secret",
        "api_key",
        "authorization",
        "cookie",
        "csrftoken",
        "session_key",
    }
)

_REDACTED: Final[str] = "[redacted]"


class CorrelationIdFilter(logging.Filter):
    """Attach the current correlation id to every record.

    A filter rather than a formatter concern, so the plain console formatter
    used in development can reference ``%(correlation_id)s`` too.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        if not hasattr(record, "correlation_id"):
            record.correlation_id = get_correlation_id()
        return True


class JsonFormatter(logging.Formatter):
    """Render a record as a single JSON object."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": dt.datetime.fromtimestamp(record.created, tz=dt.UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "event": record.getMessage(),
            "correlation_id": getattr(record, "correlation_id", get_correlation_id()),
        }

        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        if record.stack_info:
            payload["stack"] = self.formatStack(record.stack_info)

        for key, value in record.__dict__.items():
            if key in _RESERVED or key.startswith("_"):
                continue
            payload[key] = _REDACTED if key.lower() in _REDACT else _coerce(value)

        return json.dumps(payload, default=str, ensure_ascii=False)


def _coerce(value: Any) -> Any:
    """Make a value JSON-safe without losing Decimal precision to float."""
    import decimal
    import uuid

    if isinstance(value, decimal.Decimal | uuid.UUID):
        return str(value)
    if isinstance(value, dt.datetime | dt.date):
        return value.isoformat()
    return value
