"""The API response envelope.

Every response the API emits has the same four top-level keys, so a client
never has to guess the shape::

    {"success": true,  "data": {...}, "error": null, "meta": null}
    {"success": false, "data": null,  "error": {"code": ..., "message": ..., "details": ...}, "meta": null}

``message`` is operator-facing and Spanish by default (it goes through Django's
translation machinery). ``code`` is a stable machine identifier that clients
may branch on; it must never be reworded once released.
"""

from __future__ import annotations

from typing import Any, Final, TypedDict

__all__ = ["Envelope", "ErrorCode", "ErrorPayload", "error", "success"]


class ErrorPayload(TypedDict):
    code: str
    message: str
    details: dict[str, Any]


class Envelope(TypedDict):
    success: bool
    data: Any
    error: ErrorPayload | None
    meta: dict[str, Any] | None


class ErrorCode:
    """Stable error identifiers. Add, never rename."""

    VALIDATION_FAILED: Final = "validation_failed"
    NOT_FOUND: Final = "not_found"
    PERMISSION_DENIED: Final = "permission_denied"
    NOT_AUTHENTICATED: Final = "not_authenticated"
    METHOD_NOT_ALLOWED: Final = "method_not_allowed"
    CONFLICT: Final = "conflict"
    THROTTLED: Final = "throttled"
    IDEMPOTENCY_KEY_REUSED: Final = "idempotency_key_reused"
    UNIT_CONVERSION_FAILED: Final = "unit_conversion_failed"
    INTERNAL_ERROR: Final = "internal_error"


def success(data: Any = None, *, meta: dict[str, Any] | None = None) -> Envelope:
    return {"success": True, "data": data, "error": None, "meta": meta}


def error(
    code: str,
    message: str,
    *,
    details: dict[str, Any] | None = None,
    meta: dict[str, Any] | None = None,
) -> Envelope:
    return {
        "success": False,
        "data": None,
        "error": {"code": code, "message": message, "details": details or {}},
        "meta": meta,
    }
