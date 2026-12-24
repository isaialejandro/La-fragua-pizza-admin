"""Exception handler and permission-class tests.

The 500 case is the one that matters most: an unhandled exception must hand the
client a correlation id and nothing else. A stack trace, a SQL fragment or a
file path in an error body is an information leak.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.http import Http404
from rest_framework import exceptions as drf_exceptions
from rest_framework.test import APIRequestFactory
from rest_framework.views import APIView

from apps.core.api.envelope import ErrorCode, error, success
from apps.core.api.exceptions import exception_handler
from apps.core.api.permissions import RequiresPermission
from apps.core.units import UnitConversionError

pytestmark = pytest.mark.unit


def _handle(exc: Exception) -> Any:
    request = APIRequestFactory().get("/api/v1/ingredients/")
    return exception_handler(exc, {"request": request, "view": APIView()})


class TestEnvelopeHelpers:
    def test_success_shape(self) -> None:
        assert success({"id": 1}) == {
            "success": True,
            "data": {"id": 1},
            "error": None,
            "meta": None,
        }

    def test_error_shape(self) -> None:
        envelope = error(ErrorCode.NOT_FOUND, "No existe")

        assert envelope["success"] is False
        assert envelope["data"] is None
        assert envelope["error"] == {
            "code": "not_found",
            "message": "No existe",
            "details": {},
        }


class TestExceptionHandler:
    def test_not_found(self) -> None:
        response = _handle(drf_exceptions.NotFound())

        assert response.status_code == 404
        assert response.data["error"]["code"] == ErrorCode.NOT_FOUND

    def test_django_http404_is_normalised(self) -> None:
        response = _handle(Http404("nope"))

        assert response.status_code == 404
        assert response.data["error"]["code"] == ErrorCode.NOT_FOUND

    def test_django_permission_denied_is_normalised(self) -> None:
        response = _handle(PermissionDenied())

        assert response.status_code == 403
        assert response.data["error"]["code"] == ErrorCode.PERMISSION_DENIED

    def test_not_authenticated(self) -> None:
        response = _handle(drf_exceptions.NotAuthenticated())

        assert response.data["error"]["code"] == ErrorCode.NOT_AUTHENTICATED

    def test_method_not_allowed(self) -> None:
        response = _handle(drf_exceptions.MethodNotAllowed("PATCH"))

        assert response.status_code == 405
        assert response.data["error"]["code"] == ErrorCode.METHOD_NOT_ALLOWED

    def test_drf_validation_error_keeps_field_details(self) -> None:
        response = _handle(drf_exceptions.ValidationError({"name": ["Requerido."]}))

        assert response.status_code == 400
        assert response.data["error"]["code"] == ErrorCode.VALIDATION_FAILED
        assert response.data["error"]["details"]["name"] == ["Requerido."]

    def test_django_validation_error_keeps_field_details(self) -> None:
        response = _handle(DjangoValidationError({"base_unit": ["Inmutable."]}))

        assert response.status_code == 400
        assert "base_unit" in response.data["error"]["details"]

    def test_django_validation_error_without_a_field(self) -> None:
        response = _handle(DjangoValidationError("algo salio mal"))

        assert response.status_code == 400
        assert response.data["error"]["code"] == ErrorCode.VALIDATION_FAILED

    def test_unit_conversion_error_is_a_400_with_its_own_code(self) -> None:
        response = _handle(UnitConversionError("needs density"))

        assert response.status_code == 400
        assert response.data["error"]["code"] == ErrorCode.UNIT_CONVERSION_FAILED
        assert "needs density" in response.data["error"]["message"]

    def test_integrity_error_becomes_a_409_conflict(self) -> None:
        """A lost race, not a payload the client can fix."""
        response = _handle(IntegrityError("duplicate key"))

        assert response.status_code == 409
        assert response.data["error"]["code"] == ErrorCode.CONFLICT

    def test_an_integrity_error_does_not_leak_the_sql(self) -> None:
        response = _handle(IntegrityError('duplicate key value violates "core_setting_pkey"'))

        assert "core_setting_pkey" not in str(response.data)

    def test_an_unhandled_exception_becomes_a_bare_500(self) -> None:
        response = _handle(RuntimeError("database password is hunter2"))

        assert response.status_code == 500
        assert response.data["error"]["code"] == ErrorCode.INTERNAL_ERROR
        assert "hunter2" not in str(response.data)
        assert "RuntimeError" not in str(response.data)

    def test_every_error_carries_a_correlation_id(self) -> None:
        response = _handle(RuntimeError("boom"))

        assert "correlation_id" in response.data["meta"]

    def test_throttled(self) -> None:
        response = _handle(drf_exceptions.Throttled(wait=30))

        assert response.status_code == 429
        assert response.data["error"]["code"] == ErrorCode.THROTTLED


class _View(APIView):
    permission_map = {"list": "catalog.view_catalog", "ping": ""}
    action: str | None = None


class TestRequiresPermission:
    def _check(self, user: Any, action: str | None) -> bool:
        view = _View()
        view.action = action
        request = APIRequestFactory().get("/")
        request.user = user
        return RequiresPermission().has_permission(request, view)

    def test_anonymous_is_refused(self) -> None:
        class Anon:
            is_authenticated = False

        assert self._check(Anon(), "list") is False

    def test_an_undeclared_action_is_refused(self) -> None:
        class Allowed:
            is_authenticated = True

            def has_perm(self, _perm: str) -> bool:
                return True

        assert self._check(Allowed(), "destroy") is False

    def test_an_empty_requirement_allows_any_authenticated_user(self) -> None:
        class NoPerms:
            is_authenticated = True

            def has_perm(self, _perm: str) -> bool:
                return False

        assert self._check(NoPerms(), "ping") is True

    def test_the_declared_codename_is_the_one_checked(self) -> None:
        asked: list[str] = []

        class Recorder:
            is_authenticated = True

            def has_perm(self, perm: str) -> bool:
                asked.append(perm)
                return True

        assert self._check(Recorder(), "list") is True
        assert asked == ["catalog.view_catalog"]


def test_decimal_survives_the_envelope_without_becoming_a_float() -> None:
    envelope = success({"cost": Decimal("0.0280")})

    assert envelope["data"]["cost"] == Decimal("0.0280")
    assert isinstance(envelope["data"]["cost"], Decimal)


class TestDetailSplitting:
    """How a DRF detail payload becomes message + per-field details."""

    def test_a_single_detail_key_becomes_the_message(self) -> None:
        response = _handle(drf_exceptions.PermissionDenied("Sin permiso."))

        assert response.data["error"]["message"] == "Sin permiso."
        assert response.data["error"]["details"] == {}

    @pytest.mark.usefixtures("in_english")
    def test_a_list_detail_is_kept_under_errors(self) -> None:
        response = _handle(drf_exceptions.ValidationError(["Primero.", "Segundo."]))

        details = response.data["error"]["details"]
        assert details["errors"] == ["Primero.", "Segundo."]
        assert response.data["error"]["message"] == "The submitted data is not valid."

    def test_an_unmapped_drf_exception_falls_back_to_internal_error(self) -> None:
        """A DRF exception with no entry in the code map must still be handled."""

        class Unmapped(drf_exceptions.APIException):
            status_code = 418
            default_detail = "Soy una tetera."

        response = _handle(Unmapped())

        assert response.status_code == 418
        assert response.data["error"]["code"] == ErrorCode.INTERNAL_ERROR
        assert response.data["error"]["message"] == "Soy una tetera."
