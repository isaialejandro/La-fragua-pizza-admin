"""``?filter=field:operator:value``: allow-listed, one condition each, combined with AND."""

from __future__ import annotations

from collections.abc import Callable
from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, Category, Ingredient

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

URL = "/api/v1/ingredients/"


@pytest.fixture
def reader(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    api.force_authenticate(grant(user, "catalog.view_catalog"))
    return api


@pytest.fixture
def shelves(category: Category) -> None:
    brand = Brand.objects.create(name="Caputo", slug="caputo")
    Ingredient.objects.create(
        name="Harina", category=category, brand=brand, base_unit="g", par_qty_base=Decimal(20000)
    )
    Ingredient.objects.create(name="Jalapeño", base_unit="g", par_qty_base=Decimal(500))
    old = Ingredient.objects.create(
        name="Cajas", base_unit="each", active=False, par_qty_base=Decimal(20)
    )
    Ingredient.objects.filter(pk=old.pk).update(updated_at=timezone.now() - timedelta(days=60))


def found(api: APIClient, *filters: str) -> list[str]:
    response = api.get(URL, {"filter": list(filters)})
    assert response.status_code == 200, response.json()
    return [row["name"] for row in response.json()["data"]]


@pytest.mark.parametrize(
    ("condition", "expected"),
    [
        ("name_es:contains:PEÑ", ["Jalapeño"]),
        ("name_es:eq:harina", ["Harina"]),
        ("name_es:empty:", []),
        ("base_unit:in:each", ["Cajas"]),
        ("base_unit:not_in:each", ["Harina", "Jalapeño"]),
        ("active:is:false", ["Cajas"]),
        # Typed in kg, L or pieces, whatever the row is counted in.
        ("par_qty_base:eq:20", ["Cajas", "Harina"]),
        ("par_qty_base:range:0.4,1", ["Jalapeño"]),
        ("par_qty_base:range:19,", ["Cajas", "Harina"]),
        ("updated_at:preset:today", ["Harina", "Jalapeño"]),
        ("updated_at:preset:this_week", ["Harina", "Jalapeño"]),
        ("updated_at:preset:this_month", ["Harina", "Jalapeño"]),
        ("updated_at:preset:last_30_days", ["Harina", "Jalapeño"]),
        ("updated_at:range:,2000-01-01", []),
    ],
)
def test_each_operator(
    reader: APIClient, shelves: None, condition: str, expected: list[str]
) -> None:
    assert found(reader, condition) == expected


def test_records_match_any_of_or_none_of(reader: APIClient, shelves: None) -> None:
    brand = Brand.objects.get()

    assert found(reader, f"brand:in:{brand.pk}") == ["Harina"]
    # Having no brand is not having that brand.
    assert found(reader, f"brand:not_in:{brand.pk}") == ["Cajas", "Jalapeño"]


def test_conditions_combine_with_and(reader: APIClient, shelves: None) -> None:
    assert found(reader, "base_unit:in:g", "par_qty_base:range:,1") == ["Jalapeño"]


@pytest.mark.parametrize(
    "condition",
    [
        "current_unit_cost:eq:1",
        "name_es:regex:x",
        "active:contains:x",
        "brand:in:abc",
        "brand:in:",
        "active:is:maybe",
        "par_qty_base:eq:NaN",
        "par_qty_base:range:,",
        "updated_at:preset:someday",
        "updated_at:range:yesterday,",
        "name_es",
    ],
)
def test_refuses_what_is_not_allowed(reader: APIClient, shelves: None, condition: str) -> None:
    assert reader.get(URL, {"filter": condition}).status_code == 400


def test_refuses_too_many_conditions(reader: APIClient, shelves: None) -> None:
    assert reader.get(URL, {"filter": ["active:is:true"] * 21}).status_code == 400
