"""The OpenAPI contract must describe what the API actually returns.

This file exists because of a real bug. ``EnvelopeMixin`` wraps every response
at runtime, but drf-spectacular's default AutoSchema described the *unwrapped*
body. The committed contract therefore claimed ``ingredients_retrieve``
returned an ``Ingredient``, while it really returned
``{success, data: Ingredient, error, meta}``.

Nothing caught it. The backend tests asserted the runtime shape and passed; the
schema generated cleanly with ``--fail-on-warn``. It only surfaced when the
TypeScript client was generated and came out confidently wrong.

So these tests compare the generated schema against a live response for the
same endpoint, which is the only assertion that could have failed.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from drf_spectacular.generators import SchemaGenerator
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

ENVELOPE_KEYS = {"success", "data", "error", "meta"}


@pytest.fixture
def schema() -> dict[str, Any]:
    return SchemaGenerator().get_schema(request=None, public=True)


def _response_schema(schema: dict[str, Any], path: str, method: str) -> dict[str, Any]:
    operation = schema["paths"][path][method]
    content = operation["responses"]["200"]["content"]["application/json"]
    return content["schema"]


def _resolve(schema: dict[str, Any], node: dict[str, Any]) -> dict[str, Any]:
    """Follow a $ref one level into components."""
    ref = node.get("$ref")
    if not ref:
        return node
    name = ref.rsplit("/", 1)[-1]
    return schema["components"]["schemas"][name]


class TestResponsesAreEnveloped:
    def test_every_200_response_is_enveloped(self, schema: dict[str, Any]) -> None:
        """The guard against a future endpoint forgetting the envelope."""
        unenveloped: list[str] = []

        for path, methods in schema["paths"].items():
            for method, operation in methods.items():
                response = operation.get("responses", {}).get("200")
                if not response:
                    continue
                content = response.get("content", {}).get("application/json")
                if not content:
                    continue
                resolved = _resolve(schema, content["schema"])
                properties = set(resolved.get("properties", {}))
                if not ENVELOPE_KEYS.issubset(properties):
                    unenveloped.append(f"{method.upper()} {path}")

        assert not unenveloped, f"not enveloped in the contract: {unenveloped}"

    def test_retrieve_is_enveloped(self, schema: dict[str, Any]) -> None:
        """The specific operation whose contract was wrong."""
        body = _response_schema(schema, "/api/v1/ingredients/{id}/", "get")

        assert ENVELOPE_KEYS.issubset(body["properties"])
        assert body["properties"]["data"]["$ref"].endswith("/Ingredient")

    def test_list_is_enveloped_exactly_once(self, schema: dict[str, Any]) -> None:
        """Paginated responses must not be wrapped twice."""
        body = _resolve(schema, _response_schema(schema, "/api/v1/ingredients/", "get"))

        assert ENVELOPE_KEYS.issubset(body["properties"])
        data = body["properties"]["data"]
        assert data["type"] == "array", "data should be the array, not another envelope"
        assert "success" not in data.get("properties", {})

    def test_the_error_payload_is_typed(self, schema: dict[str, Any]) -> None:
        """`code` is what clients branch on, so it must appear in the contract."""
        body = _response_schema(schema, "/api/v1/ingredients/{id}/", "get")
        error = body["properties"]["error"]

        assert set(error["properties"]) >= {"code", "message", "details"}

    def test_decimals_are_strings_not_numbers(self, schema: dict[str, Any]) -> None:
        """A JSON number would hand the client a float and lose precision."""
        ingredient = schema["components"]["schemas"]["Ingredient"]

        for field in ("current_unit_cost", "par_qty_base", "min_on_hand_base"):
            assert ingredient["properties"][field]["type"] == "string", field


class TestContractMatchesRuntime:
    """The assertion that would have caught the bug: schema versus live response."""

    def test_retrieve_body_matches_its_declared_schema(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
        schema: dict[str, Any],
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        actual = api.get(f"/api/v1/ingredients/{flour.pk}/").json()
        declared = _response_schema(schema, "/api/v1/ingredients/{id}/", "get")

        assert set(actual) == set(
            declared["properties"]
        ), "top-level keys of the live response differ from the contract"

    def test_list_body_matches_its_declared_schema(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
        schema: dict[str, Any],
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        actual = api.get("/api/v1/ingredients/").json()
        declared = _resolve(
            schema, _response_schema(schema, "/api/v1/ingredients/", "get")
        )

        assert set(actual) == set(declared["properties"])
        assert isinstance(actual["data"], list)

    def test_a_declared_decimal_field_arrives_as_a_string(
        self,
        api: APIClient,
        user: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
    ) -> None:
        api.force_authenticate(grant(user, "catalog.view_catalog"))

        body = api.get(f"/api/v1/ingredients/{flour.pk}/").json()

        assert isinstance(body["data"]["par_qty_base"], str)
        assert body["data"]["par_qty_base"] == "50000.000"
