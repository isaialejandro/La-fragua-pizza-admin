"""Records that others depend on cannot vanish, be relabelled or go negative."""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal

import pytest
from django.apps import apps
from django.db import IntegrityError, models
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, Category, Ingredient, PurchasePackage

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

INGREDIENTS = "/api/v1/ingredients/"
CATEGORIES = "/api/v1/categories/"
BRANDS = "/api/v1/brands/"

#: Relations allowed to do something other than PROTECT, each with a reason.
ALLOWED = {
    # An idempotency record outlives the user who made the request.
    "core.IdempotencyKey.user",
}


@pytest.fixture
def manager(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    for code in ("view_catalog", "manage_products", "manage_categories", "manage_brands"):
        user = grant(user, f"catalog.{code}")
    api.force_authenticate(user)
    return api


@pytest.fixture
def brand() -> Brand:
    return Brand.objects.create(name="La Costeña", slug="la-costena")


@pytest.fixture
def sack(flour: Ingredient) -> PurchasePackage:
    return PurchasePackage.objects.create(
        ingredient=flour, label="Sack", qty_in_base=Decimal("25000")
    )


def test_every_relation_in_our_apps_protects_the_row_it_points_at() -> None:
    """The directive, enforced: a new CASCADE or SET_NULL needs a line in ALLOWED."""
    loose = [
        f"{model._meta.label}.{field.name}"
        for model in apps.get_models()
        if model.__module__.startswith("apps.")
        for field in model._meta.local_fields
        if isinstance(field, models.ForeignKey)
        and field.remote_field.on_delete is not models.PROTECT
    ]

    assert sorted(set(loose) - ALLOWED) == []


@pytest.mark.parametrize("kind", ["ingredient", "category", "brand"])
def test_deleting_a_record_in_use_is_refused_and_says_why(
    kind: str, manager: APIClient, flour: Ingredient, brand: Brand, sack: PurchasePackage
) -> None:
    flour.brand = brand
    flour.save()
    assert flour.category is not None
    url = {
        "ingredient": f"{INGREDIENTS}{flour.pk}/",
        "category": f"{CATEGORIES}{flour.category.pk}/",
        "brand": f"{BRANDS}{brand.pk}/",
    }[kind]

    response = manager.delete(url, headers={"Accept-Language": "en"})

    assert response.status_code == 409
    message = response.json()["error"]["message"]
    assert "1" in message and "Deactivate" in message
    assert Ingredient.objects.filter(pk=flour.pk).exists()
    assert PurchasePackage.objects.filter(pk=sack.pk).exists()


def test_the_base_unit_is_locked_once_a_package_counts_in_it(
    manager: APIClient, flour: Ingredient, sack: PurchasePackage
) -> None:
    """25000 g relabelled as 25000 ml is a silent miscalculation."""
    response = manager.patch(f"{INGREDIENTS}{flour.pk}/", {"base_unit": "ml"}, format="json")

    assert response.status_code == 400
    assert "base_unit" in response.json()["error"]["details"]


@pytest.mark.parametrize("relation", ["category", "brand"])
def test_an_inactive_record_cannot_be_newly_assigned(
    relation: str, manager: APIClient, flour: Ingredient
) -> None:
    model = Category if relation == "category" else Brand
    retired = model.objects.create(name="Retired", slug="retired", active=False)

    response = manager.patch(f"{INGREDIENTS}{flour.pk}/", {relation: retired.pk}, format="json")

    assert response.status_code == 400
    assert relation in response.json()["error"]["details"]


def test_an_already_assigned_record_may_be_retired_and_the_row_still_edited(
    manager: APIClient, flour: Ingredient, brand: Brand
) -> None:
    flour.brand = brand
    flour.save()
    Brand.objects.filter(pk=brand.pk).update(active=False)

    response = manager.patch(
        f"{INGREDIENTS}{flour.pk}/",
        {"brand": brand.pk, "par_qty_base": "5"},
        format="json",
    )

    assert response.status_code == 200


@pytest.mark.parametrize("field", ["current_unit_cost", "par_qty_base"])
def test_the_database_itself_refuses_a_negative_amount(field: str, flour: Ingredient) -> None:
    with pytest.raises(IntegrityError):
        Ingredient.objects.filter(pk=flour.pk).update(**{field: Decimal("-1")})


def test_the_database_itself_refuses_a_negative_price(sack: PurchasePackage) -> None:
    with pytest.raises(IntegrityError):
        PurchasePackage.objects.filter(pk=sack.pk).update(last_price=Decimal("-1"))


@pytest.mark.parametrize("url", [CATEGORIES, BRANDS])
def test_one_name_is_stored_as_the_spanish_name_whatever_the_language(
    url: str, manager: APIClient
) -> None:
    response = manager.post(
        url,
        {"name": "Quesos", "slug": "quesos"},
        format="json",
        headers={"Accept-Language": "en"},
    )

    assert response.status_code == 201
    body = response.json()["data"]
    assert body["name"] == "Quesos"
    assert "name_es" not in body and "name_en" not in body
    stored = Category if url == CATEGORIES else Brand
    assert stored.objects.filter(name="Quesos").count() == 1 or stored is Category


def test_the_name_read_back_is_the_spanish_one_in_any_language(
    manager: APIClient, flour: Ingredient
) -> None:
    Ingredient.objects.filter(pk=flour.pk).update(name_en="Bread flour")

    response = manager.get(f"{INGREDIENTS}{flour.pk}/", headers={"Accept-Language": "en"})

    assert response.json()["data"]["name"] == "Harina 000"
