"""Amounts typed per kilo or litre are converted once, on the server."""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

INGREDIENTS = "/api/v1/ingredients/"


@pytest.fixture
def manager(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    buyer = grant(user, "inventory.view_cost")
    api.force_authenticate(grant(buyer, "catalog.manage_products"))
    return api


def create(api: APIClient, **fields: str) -> tuple[int, dict[str, Any]]:
    response = api.post(INGREDIENTS, {"name": "Harina", "base_unit": "g", **fields}, format="json")
    return response.status_code, response.json()


def test_amounts_given_per_kilo_are_stored_per_gram(manager: APIClient) -> None:
    status, body = create(
        manager,
        entry_unit="kg",
        current_unit_cost="120",
        par_qty_base="5",
        min_on_hand_base="1",
    )

    assert status == 201
    stored = Ingredient.objects.get(pk=body["data"]["id"])
    assert stored.current_unit_cost == Decimal("0.12")
    assert stored.par_qty_base == Decimal("5000")
    assert stored.min_on_hand_base == Decimal("1000")
    assert "entry_unit" not in body["data"]


def test_a_price_per_kilo_keeps_its_cents(manager: APIClient) -> None:
    status, body = create(manager, entry_unit="kg", current_unit_cost="28.55")

    assert status == 201
    assert body["data"]["current_unit_cost"] == "0.028550"


def test_without_an_entry_unit_amounts_are_already_in_the_base_unit(
    manager: APIClient,
) -> None:
    _, body = create(manager, par_qty_base="5000")

    assert body["data"]["par_qty_base"] == "5000.000"


def test_a_partial_update_converts_only_what_it_sends(
    manager: APIClient, flour: Ingredient
) -> None:
    Ingredient.objects.filter(pk=flour.pk).update(par_qty_base=Decimal("700"))

    response = manager.patch(
        f"{INGREDIENTS}{flour.pk}/",
        {"entry_unit": "kg", "min_on_hand_base": "2"},
        format="json",
    )

    assert response.status_code == 200
    flour.refresh_from_db()
    assert (flour.par_qty_base, flour.min_on_hand_base) == (Decimal("700"), Decimal("2000"))


def test_a_volume_unit_for_a_dry_ingredient_is_refused(manager: APIClient) -> None:
    status, body = create(manager, entry_unit="l", par_qty_base="1")

    assert status == 400
    assert "entry_unit" in body["error"]["details"]


def test_a_quantity_too_large_once_converted_is_refused_not_crashed(
    manager: APIClient,
) -> None:
    status, body = create(manager, entry_unit="kg", par_qty_base="99999999999")

    assert status == 400
    assert "par_qty_base" in body["error"]["details"]


@pytest.mark.parametrize(
    ("qty", "unit"),
    [("-1", "kg"), ("0", "kg"), ("0.0001", "g"), ("9999999999", "kg")],
    ids=["negative", "zero", "rounds-to-zero", "overflows-column"],
)
def test_a_package_size_out_of_range_is_refused_on_qty(
    manager: APIClient, flour: Ingredient, qty: str, unit: str
) -> None:
    response = manager.post(
        "/api/v1/purchase-packages/",
        {"ingredient": flour.pk, "label": "Costal", "qty": qty, "unit": unit},
        format="json",
    )

    assert response.status_code == 400, response.json()
    assert "qty" in response.json()["error"]["details"]
