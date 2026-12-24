"""The DRF exception handler.

Two obligations, and they pull in opposite directions:

* The operator needs a message that says what to do about it.
* The client must learn nothing about the database, the filesystem or the
  stack. So an unhandled exception becomes a generic 500 whose detail exists
  only in the server log, keyed by correlation id.

Errors are never swallowed. Anything that reaches the generic branch is logged
at ``exception`` level before the sanitised response goes out.
"""

from __future__ import annotations

import logging
from typing import Any

from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db.models import ProtectedError
from django.http import Http404
from django.utils.translation import gettext as _
from rest_framework import exceptions as drf_exceptions
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from apps.core.api.envelope import ErrorCode, error
from apps.core.correlation import get_correlation_id
from apps.core.units import UnitConversionError

logger = logging.getLogger(__name__)

__all__ = ["Conflict", "KeyReused", "exception_handler"]


class Conflict(drf_exceptions.APIException):
    """The request is well formed but the current state does not allow it."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


class KeyReused(Conflict):
    """An Idempotency-Key sent again with a different request."""


_CODE_BY_EXCEPTION: dict[type[Exception], str] = {
    # Subclass first: the lookup takes the first match.
    KeyReused: ErrorCode.IDEMPOTENCY_KEY_REUSED,
    Conflict: ErrorCode.CONFLICT,
    drf_exceptions.ValidationError: ErrorCode.VALIDATION_FAILED,
    drf_exceptions.NotFound: ErrorCode.NOT_FOUND,
    drf_exceptions.PermissionDenied: ErrorCode.PERMISSION_DENIED,
    drf_exceptions.NotAuthenticated: ErrorCode.NOT_AUTHENTICATED,
    drf_exceptions.AuthenticationFailed: ErrorCode.NOT_AUTHENTICATED,
    drf_exceptions.MethodNotAllowed: ErrorCode.METHOD_NOT_ALLOWED,
    drf_exceptions.Throttled: ErrorCode.THROTTLED,
}


def exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    """Translate an exception into the project envelope."""
    # Normalise the Django-native exceptions DRF does not handle itself.
    if isinstance(exc, DjangoValidationError):
        exc = drf_exceptions.ValidationError(detail=_django_validation_detail(exc))
    elif isinstance(exc, Http404):
        exc = drf_exceptions.NotFound()
    elif isinstance(exc, PermissionDenied):
        exc = drf_exceptions.PermissionDenied()
    elif isinstance(exc, UnitConversionError):
        return _response(
            status.HTTP_400_BAD_REQUEST,
            ErrorCode.UNIT_CONVERSION_FAILED,
            str(exc),
        )
    elif isinstance(exc, ProtectedError):
        # Before IntegrityError, its parent: this one is not a race, and the
        # person needs to know what still depends on the row.
        return _response(
            status.HTTP_409_CONFLICT,
            ErrorCode.CONFLICT,
            _("It cannot be deleted: %(count)s record(s) still use it. Deactivate it instead.")
            % {"count": len(exc.protected_objects)},
        )
    elif isinstance(exc, IntegrityError):
        # A race the application lost, not a client mistake it can fix by
        # changing the payload. Log it: a recurring one is a missing guard.
        logger.warning("api.integrity_error", exc_info=exc)
        return _response(
            status.HTTP_409_CONFLICT,
            ErrorCode.CONFLICT,
            _("This conflicted with a concurrent change. Try again."),
        )

    response = drf_exception_handler(exc, context)

    if response is None:
        # Unhandled. The client gets nothing but a correlation id.
        logger.exception("api.unhandled_exception", exc_info=exc)
        return _response(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            ErrorCode.INTERNAL_ERROR,
            _("Something went wrong. Quote the reference when reporting this."),
        )

    code = _code_for(exc)
    detail = response.data
    message, details = _split_detail(detail)

    response.data = error(code, message, details=details, meta=_meta())
    return response


def _code_for(exc: Exception) -> str:
    for exc_type, code in _CODE_BY_EXCEPTION.items():
        if isinstance(exc, exc_type):
            return code
    return ErrorCode.INTERNAL_ERROR


def _split_detail(detail: Any) -> tuple[str, dict[str, Any]]:
    """Separate a human message from per-field details."""
    if isinstance(detail, dict):
        if "detail" in detail and len(detail) == 1:
            return str(detail["detail"]), {}
        return _("The submitted data is not valid."), dict(detail)
    if isinstance(detail, list):
        return _("The submitted data is not valid."), {"errors": detail}
    return str(detail), {}


def _django_validation_detail(exc: DjangoValidationError) -> Any:
    if hasattr(exc, "message_dict"):
        return exc.message_dict
    return list(exc.messages)


def _response(http_status: int, code: str, message: str) -> Response:
    return Response(error(code, message, meta=_meta()), status=http_status)


def _meta() -> dict[str, Any]:
    return {"correlation_id": get_correlation_id()}
