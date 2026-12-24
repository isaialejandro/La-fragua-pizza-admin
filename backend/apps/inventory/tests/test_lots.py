"""Lots: each delivery with its own expiry, and the week's warning."""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, Ingredient, PurchasePackage
from apps.core.business_date import business_date_for
from apps.inventory.models import StockLot

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

LOTS = "/api/v1/stock-lots/"
INGREDIENTS = "/api/v1/ingredients/"


def day(offset: int) -> str:
    return (business_date_for(timezone.now()) + dt.timedelta(days=offset)).isoformat()


@pytest.fixture
def buyer(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    for code in ("inventory.view_stock", "inventory.register_purchase", "catalog.manage_products"):
        user = grant(user, code)
    api.force_authenticate(user)
    return api


@pytest.fixture
def milk() -> Ingredient:
    return Ingredient.objects.create(name="Leche", base_unit="ml")


@pytest.fixture
def carton(milk: Ingredient) -> PurchasePackage:
    return PurchasePackage.objects.create(ingredient=milk, label="1 L", qty_in_base=Decimal(1000))


def add(api: APIClient, ingredient: Ingredient, **fields: Any) -> tuple[int, dict[str, Any]]:
    response = api.post(
        LOTS,
        {"ingredient": ingredient.pk, **fields},
        format="json",
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )
    return response.status_code, response.json()


def test_a_batch_and_a_later_purchase_keep_their_own_expiry(
    buyer: APIClient, milk: Ingredient, carton: PurchasePackage
) -> None:
    first, _ = add(buyer, milk, package=carton.pk, package_count=12, expires_on=day(30))
    second, _ = add(buyer, milk, qty="3", unit="l", expires_on=day(3))

    assert (first, second) == (201, 201)
    lots = list(StockLot.objects.values_list("qty_base", flat=True))
    assert lots == [Decimal("3000"), Decimal("12000")]


def test_the_expiry_date_is_mandatory(buyer: APIClient, milk: Ingredient) -> None:
    status, body = add(buyer, milk, qty="1", unit="l")

    assert status == 400
    assert "expires_on" in body["error"]["details"]


def test_expiring_lists_the_coming_week_and_the_already_expired(
    buyer: APIClient, milk: Ingredient
) -> None:
    for offset in (-1, 7, 8):
        add(buyer, milk, qty="1", unit="l", received_on=day(-30), expires_on=day(offset))

    data = buyer.get(LOTS, {"expiring": "true"}).json()["data"]

    assert [lot["days_left"] for lot in data] == [-1, 7]
    assert data[0]["ingredient_name"] == "Leche"
    assert data[0]["brand_name"] is None


@pytest.mark.parametrize(
    ("fields", "field"),
    [
        ({"qty": "1", "unit": "kg"}, "unit"),
        ({"unit": "l"}, "qty"),
        ({"qty": "0", "unit": "l"}, "qty"),
        ({"qty": "1", "unit": "l", "expires_on": "2020-01-01"}, "expires_on"),
    ],
)
def test_a_lot_that_makes_no_sense_is_refused(
    fields: dict[str, str], field: str, buyer: APIClient, milk: Ingredient
) -> None:
    status, body = add(buyer, milk, **{"expires_on": day(5), **fields})

    assert status == 400
    assert field in body["error"]["details"]


def test_a_package_must_belong_to_the_ingredient_and_be_counted(
    buyer: APIClient, milk: Ingredient, carton: PurchasePackage, flour: Ingredient
) -> None:
    _, wrong = add(buyer, flour, package=carton.pk, package_count=1, expires_on=day(5))
    _, uncounted = add(buyer, milk, package=carton.pk, expires_on=day(5))

    assert "package" in wrong["error"]["details"]
    assert "package_count" in uncounted["error"]["details"]


def test_a_lots_dates_can_be_corrected_but_its_quantity_cannot_be_rewritten(
    buyer: APIClient, milk: Ingredient
) -> None:
    _, body = add(buyer, milk, qty="1", unit="l", expires_on=day(5))
    url = f"{LOTS}{body['data']['id']}/"

    response = buyer.patch(url, {"expires_on": day(9), "qty_base": "5"}, format="json")

    assert response.status_code == 200
    lot = StockLot.objects.get()
    assert (str(lot.expires_on), lot.qty_base) == (day(9), Decimal("1000"))
    assert response.json()["data"]["remaining"] == "1000.000"
    assert str(lot).startswith("Leche")


def test_an_ingredient_with_lots_keeps_its_base_unit_and_cannot_be_deleted(
    buyer: APIClient, milk: Ingredient
) -> None:
    add(buyer, milk, qty="1", unit="l", expires_on=day(5))
    url = f"{INGREDIENTS}{milk.pk}/"

    assert buyer.patch(url, {"base_unit": "g"}, format="json").status_code == 400
    assert buyer.delete(url).status_code == 409


def test_without_permission_nothing_is_shown(api: APIClient, user: User) -> None:
    api.force_authenticate(user)

    assert api.get(LOTS).status_code == 403


class TestSameNameDifferentBrand:
    @pytest.fixture
    def brand(self) -> Brand:
        return Brand.objects.create(name="Alpura", slug="alpura")

    def post(self, api: APIClient, name: str, brand: Brand | None) -> int:
        payload: dict[str, Any] = {"name": name, "base_unit": "ml"}
        if brand:
            payload["brand"] = brand.pk
        return api.post(INGREDIENTS, payload, format="json").status_code

    def test_another_brand_is_another_ingredient(
        self, buyer: APIClient, milk: Ingredient, brand: Brand
    ) -> None:
        assert self.post(buyer, "Leche", brand) == 201

    @pytest.mark.parametrize("name", ["Leche", "  leche "])
    def test_the_same_name_and_brand_is_refused_on_the_name(
        self, name: str, buyer: APIClient, milk: Ingredient
    ) -> None:
        response = buyer.post(INGREDIENTS, {"name": name, "base_unit": "ml"}, format="json")

        assert response.status_code == 400
        assert "name" in response.json()["error"]["details"]

    def test_an_ingredient_may_be_saved_again_under_its_own_name(
        self, buyer: APIClient, milk: Ingredient
    ) -> None:
        response = buyer.patch(f"{INGREDIENTS}{milk.pk}/", {"name": "Leche"}, format="json")

        assert response.status_code == 200


def test_a_lot_cannot_be_received_on_a_day_that_has_not_come(
    buyer: APIClient, milk: Ingredient
) -> None:
    tomorrow = timezone.localdate() + dt.timedelta(days=1)

    status, body = add(
        buyer, milk, qty="1", unit="l", received_on=tomorrow.isoformat(), expires_on=day(30)
    )

    assert status == 400
    assert "received_on" in body["error"]["details"]
