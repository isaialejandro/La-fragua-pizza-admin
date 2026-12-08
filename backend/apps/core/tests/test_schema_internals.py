"""Internals of the envelope-aware schema generation.

`test_schema_contract.py` asserts the finished contract is right. This file
asserts the pieces behave at their edges -- a response with no body, a schema
that is already an envelope, a `$ref` instead of inline properties. Those are
the cases that produced the double-wrapping bug, so they are worth pinning
rather than inferring from the happy path.
"""

from __future__ import annotations

from typing import Any
from unittest import mock

import pytest
from drf_spectacular.openapi import AutoSchema
from rest_framework.test import APIRequestFactory
from rest_framework.views import APIView

from apps.core.api.envelope import (
    ENVELOPE_ERROR_SCHEMA,
    ENVELOPE_META_SCHEMA,
    envelope_schema,
    is_enveloped,
)
from apps.core.api.permissions import RequiresPermission, RequiresPermissionMixin
from apps.core.api.schema import EnvelopeAutoSchema

pytestmark = pytest.mark.unit


class TestEnvelopeSchemaHelpers:
    def test_wraps_an_inner_schema(self) -> None:
        wrapped = envelope_schema({"$ref": "#/components/schemas/Ingredient"})

        assert set(wrapped["properties"]) == {"success", "data", "error", "meta"}
        assert wrapped["properties"]["data"] == {"$ref": "#/components/schemas/Ingredient"}
        assert wrapped["required"] == ["success", "data", "error", "meta"]

    def test_the_error_block_is_typed(self) -> None:
        wrapped = envelope_schema({"type": "object"})

        assert wrapped["properties"]["error"] is ENVELOPE_ERROR_SCHEMA
        assert wrapped["properties"]["meta"] is ENVELOPE_META_SCHEMA
        assert set(ENVELOPE_ERROR_SCHEMA["properties"]) == {"code", "message", "details"}

    def test_recognises_an_envelope(self) -> None:
        assert is_enveloped(envelope_schema({"type": "string"})) is True

    @pytest.mark.parametrize(
        ("label", "schema"),
        [
            ("a $ref", {"$ref": "#/components/schemas/Ingredient"}),
            ("no properties", {"type": "array"}),
            ("properties not a dict", {"properties": ["success", "data"]}),
            ("a partial envelope", {"properties": {"success": {}, "data": {}}}),
            ("empty", {}),
        ],
    )
    def test_does_not_mistake_other_shapes_for_an_envelope(
        self, label: str, schema: dict[str, Any]
    ) -> None:
        assert is_enveloped(schema) is False


def _run(response: dict[str, Any], *, paginated: bool = False) -> dict[str, Any]:
    """Run the real EnvelopeAutoSchema over a canned parent response.

    The parent is patched rather than reimplemented: a stub that re-derived the
    wrapping logic would assert a copy of the code, which is how a bug hides in
    the gap between the two.
    """
    schema = EnvelopeAutoSchema()

    with (
        mock.patch.object(AutoSchema, "_get_response_for_code", return_value=response),
        mock.patch.object(
            EnvelopeAutoSchema, "_pagination_already_enveloped", return_value=paginated
        ),
    ):
        return schema._get_response_for_code(None, 200)


class TestEnvelopeAutoSchema:
    def test_a_response_with_no_body_is_untouched(self) -> None:
        """A 204 has nothing to wrap."""
        result = _run({"description": "No response body"})

        assert result == {"description": "No response body"}

    def test_a_plain_body_gets_wrapped(self) -> None:
        result = _run({"content": {"application/json": {"schema": {"$ref": "#/c/Ingredient"}}}})
        schema = result["content"]["application/json"]["schema"]

        assert is_enveloped(schema)
        assert schema["properties"]["data"] == {"$ref": "#/c/Ingredient"}

    def test_an_already_enveloped_body_is_not_wrapped_twice(self) -> None:
        inner = envelope_schema({"type": "array"})

        result = _run({"content": {"application/json": {"schema": inner}}})

        assert result["content"]["application/json"]["schema"] is inner

    def test_a_non_dict_schema_is_skipped(self) -> None:
        result = _run({"content": {"application/json": {"schema": "not-a-dict"}}})

        assert result["content"]["application/json"]["schema"] == "not-a-dict"

    def test_a_paginated_response_is_left_to_the_paginator(self) -> None:
        """The paginator already emitted the envelope; wrapping buries the array."""
        inner = {"$ref": "#/c/PaginatedIngredientList"}

        result = _run({"content": {"application/json": {"schema": inner}}}, paginated=True)

        assert result["content"]["application/json"]["schema"] is inner

    def test_the_pagination_check_fails_closed(self) -> None:
        """If drf-spectacular's internals shift, wrap rather than crash."""

        class Exploding(EnvelopeAutoSchema):
            def _is_list_view(self, serializer: Any = None) -> bool:
                raise RuntimeError("internals changed")

        assert Exploding()._pagination_already_enveloped(None) is False

    def test_the_pagination_check_is_false_for_a_detail_view(self) -> None:
        schema = EnvelopeAutoSchema()

        with mock.patch.object(EnvelopeAutoSchema, "_is_list_view", return_value=False):
            assert schema._pagination_already_enveloped(None) is False


class _MethodView(RequiresPermissionMixin, APIView):
    """A plain APIView: no `action`, so the method name is the key."""

    permission_map = {"get": "catalog.view_catalog", "post": ""}


class TestPermissionFallbacks:
    def _check(self, view: APIView, method: str, *, has_perm: bool) -> bool:
        class Principal:
            is_authenticated = True

            def has_perm(self, _perm: str) -> bool:
                return has_perm

        request = getattr(APIRequestFactory(), method)("/")
        request.user = Principal()
        view.request = request

        return RequiresPermission().has_permission(request, view)

    def test_a_plain_apiview_falls_back_to_the_http_method(self) -> None:
        view = _MethodView()

        assert self._check(view, "get", has_perm=True) is True
        assert self._check(view, "get", has_perm=False) is False

    def test_an_empty_requirement_allows_any_authenticated_user(self) -> None:
        view = _MethodView()

        assert self._check(view, "post", has_perm=False) is True

    def test_an_undeclared_method_is_refused(self) -> None:
        view = _MethodView()

        assert self._check(view, "delete", has_perm=True) is False

    def test_no_action_and_no_request_is_refused(self) -> None:
        """Nothing to key on means deny, never allow."""
        view = _MethodView()

        assert RequiresPermission()._required(view) is None

    def test_the_mixin_exposes_a_copy_of_its_map(self) -> None:
        view = _MethodView()

        returned = view.get_permission_map()

        assert returned == {"get": "catalog.view_catalog", "post": ""}
        returned["get"] = "tampered"
        assert view.permission_map["get"] == "catalog.view_catalog"
