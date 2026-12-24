"""Shared pytest fixtures."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from decimal import Decimal
from typing import Any

import pytest
from django.contrib.auth.models import Group, Permission
from django.utils import translation
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Category, Ingredient, PurchasePackage


@pytest.fixture
def in_english() -> Iterator[None]:
    """For asserting on source strings. Not global: modeltranslation writes `name` by language."""
    with translation.override("en"):
        yield


@pytest.fixture
def api() -> APIClient:
    return APIClient()


@pytest.fixture
def make_user(db: None) -> Callable[..., User]:
    def _make(email: str = "staff@example.com", username: str | None = None, **kwargs: Any) -> User:
        # Default the username off the address so a test that cares about
        # neither can keep passing just the one it already wrote.
        return User.objects.create_user(
            username=username or email.split("@", 1)[0],
            email=email,
            password="test-pass-1234",
            **kwargs,
        )

    return _make


@pytest.fixture
def user(make_user: Callable[..., User]) -> User:
    """An authenticated user with no permissions whatsoever."""
    return make_user()


@pytest.fixture
def grant() -> Callable[[User, str], User]:
    """Grant one ``app_label.codename`` to a user."""

    def _grant(target: User, dotted: str) -> User:
        app_label, codename = dotted.split(".", 1)
        permission = Permission.objects.get(content_type__app_label=app_label, codename=codename)
        target.user_permissions.add(permission)
        # Permission caching is per-instance; drop it so the next check is fresh.
        target = User.objects.get(pk=target.pk)
        return target

    return _grant


@pytest.fixture
def role() -> Callable[[str, list[str]], Group]:
    def _role(name: str, dotted_permissions: list[str]) -> Group:
        group = Group.objects.create(name=name)
        for dotted in dotted_permissions:
            app_label, codename = dotted.split(".", 1)
            group.permissions.add(
                Permission.objects.get(content_type__app_label=app_label, codename=codename)
            )
        return group

    return _role


@pytest.fixture
def category(db: None) -> Category:
    return Category.objects.create(name="Lacteos", slug="lacteos")


@pytest.fixture
def flour(db: None, category: Category) -> Ingredient:
    """A mass-based ingredient: flour, measured in grams."""
    return Ingredient.objects.create(
        name="Harina 000",
        category=category,
        base_unit="g",
        par_qty_base=Decimal("50000.000"),
        min_on_hand_base=Decimal("10000.000"),
        current_unit_cost=Decimal("0.0280"),
    )


@pytest.fixture
def olive_oil(db: None) -> Ingredient:
    """A volume-based ingredient with a density, so g<->ml can be exercised."""
    return Ingredient.objects.create(
        name="Aceite de oliva",
        base_unit="ml",
        density_g_per_ml=Decimal("0.91800"),
        current_unit_cost=Decimal("0.1950"),
    )


@pytest.fixture
def pepperoni(db: None) -> Ingredient:
    """A countable ingredient, so count-dimension refusals can be exercised."""
    return Ingredient.objects.create(name="Pepperoni rebanado", base_unit="each")


@pytest.fixture
def flour_sack(flour: Ingredient) -> PurchasePackage:
    return PurchasePackage.objects.create(
        ingredient=flour,
        label="Costal 25 kg",
        qty_in_base=Decimal("25000.000"),
        last_price=Decimal("700.0000"),
        supplier_name="Costco",
    )
