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

__all__ = [
    "ENVELOPE_ERROR_SCHEMA",
    "ENVELOPE_META_SCHEMA",
    "Envelope",
    "ErrorCode",
    "ErrorPayload",
    "error",
    "envelope_schema",
    "is_enveloped",
    "success",
]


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


# --------------------------------------------------- OpenAPI fragments ----
# Plain dicts, kept here rather than in schema.py so that modules loaded
# during DRF settings resolution (pagination) can use them without importing
# drf_spectacular, which would be a circular import.

# The keys that mark a schema as already enveloped.
_ENVELOPE_KEYS = frozenset({"success", "data", "error", "meta"})

ENVELOPE_ERROR_SCHEMA: dict[str, Any] = {
    "type": "object",
    "nullable": True,
    "required": ["code", "message", "details"],
    "properties": {
        "code": {
            "type": "string",
            "description": (
                "Stable machine identifier. Safe to branch on; it is never reworded."
            ),
            "example": "validation_failed",
        },
        "message": {
            "type": "string",
            "description": "Operator-facing and translated. Do not branch on this.",
        },
        "details": {
            "type": "object",
            "additionalProperties": True,
            "description": "Per-field errors, keyed by field name.",
        },
    },
}

ENVELOPE_META_SCHEMA: dict[str, Any] = {
    "type": "object",
    "nullable": True,
    "properties": {
        "correlation_id": {
            "type": "string",
            "description": "Also returned in the X-Correlation-ID header.",
        },
    },
}


def envelope_schema(inner: dict[str, Any]) -> dict[str, Any]:
    """Wrap ``inner`` in the project response envelope."""
    return {
        "type": "object",
        "required": ["success", "data", "error", "meta"],
        "properties": {
            "success": {"type": "boolean", "example": True},
            "data": inner,
            "error": ENVELOPE_ERROR_SCHEMA,
            "meta": ENVELOPE_META_SCHEMA,
        },
    }


def is_enveloped(schema: dict[str, Any]) -> bool:
    """True when ``schema`` already describes an envelope."""
    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return False
    return _ENVELOPE_KEYS.issubset(properties.keys())
