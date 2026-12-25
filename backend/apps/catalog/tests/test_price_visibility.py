"""Kitchen staff read the catalogue, and no price may reach them through it."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest
from django.contrib.auth.models import Group
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient, PurchasePackage

_PRICE_KEYS = {"current_unit_cost", "last_price", "unit_cost_base", "cost", "total", "tax_total"}
_INGREDIENTS = "/api/v1/ingredients/"
_PACKAGES = "/api/v1/purchase-packages/"


@pytest.fixture
def as_role(api: APIClient, make_user: Callable[..., User]) -> Callable[[str], APIClient]:
    def _as(name: str) -> APIClient:
        call_command("seed_roles", verbosity=0)
        user = make_user(f"{name[:5].lower()}@example.com")
        user.groups.add(Group.objects.get(name=name))
        api.force_authenticate(user=User.objects.get(pk=user.pk))
        return api

    return _as


def _prices(value: Any) -> list[tuple[str, Any]]:
    """Every price key with a value, however deeply nested."""
    if isinstance(value, dict):
        here = [(k, v) for k, v in value.items() if k in _PRICE_KEYS and v is not None]
        return here + [found for child in value.values() for found in _prices(child)]
    if isinstance(value, list):
        return [found for child in value for found in _prices(child)]
    return []


@pytest.mark.django_db
@pytest.mark.parametrize("url", [_INGREDIENTS, _PACKAGES])
def test_kitchen_staff_get_no_price(
    as_role: Callable[[str], APIClient], flour_sack: PurchasePackage, url: str
) -> None:
    response = as_role("Pizzero").get(url)

    assert response.status_code == 200
    assert response.json()["data"]
    assert _prices(response.json()["data"]) == []


@pytest.mark.django_db
@pytest.mark.parametrize("name", ["Gerente de Inventario", "Gerente de Ventas", "Comprador"])
def test_staff_who_work_with_money_still_get_prices(
    as_role: Callable[[str], APIClient], flour_sack: PurchasePackage, name: str
) -> None:
    response = as_role(name).get(_INGREDIENTS)

    assert dict(_prices(response.json()["data"]))["last_price"] == "700.0000"


@pytest.mark.django_db
def test_sorting_by_cost_does_not_reveal_the_order_of_costs(
    as_role: Callable[[str], APIClient], flour: Ingredient, pepperoni: Ingredient
) -> None:
    Ingredient.objects.filter(pk=flour.pk).update(current_unit_cost=1)
    Ingredient.objects.filter(pk=pepperoni.pk).update(current_unit_cost=2)
    api = as_role("Pizzero")

    plain = api.get(_INGREDIENTS).json()["data"]
    by_cost = api.get(_INGREDIENTS, {"ordering": "-current_unit_cost"}).json()["data"]

    assert [row["id"] for row in by_cost] == [row["id"] for row in plain]


@pytest.mark.django_db
def test_a_writer_who_cannot_see_prices_cannot_overwrite_them(
    api: APIClient,
    user: User,
    grant: Callable[[User, str], User],
    flour_sack: PurchasePackage,
) -> None:
    """Their form holds no price, so whatever it sends back would be a blank."""
    Ingredient.objects.filter(pk=flour_sack.ingredient_id).update(current_unit_cost=5)
    writer = grant(user, "catalog.view_catalog")
    api.force_authenticate(user=grant(writer, "catalog.manage_products"))

    ingredient = api.patch(
        f"{_INGREDIENTS}{flour_sack.ingredient_id}/", {"current_unit_cost": "0"}, format="json"
    )
    package = api.patch(f"{_PACKAGES}{flour_sack.pk}/", {"last_price": None}, format="json")

    assert (ingredient.status_code, package.status_code) == (200, 200)
    flour_sack.refresh_from_db()
    assert flour_sack.last_price == 700
    assert flour_sack.ingredient.current_unit_cost == 5
