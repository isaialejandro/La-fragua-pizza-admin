"""Filtering, searching and ordering on the catalogue lists.

The controls are declared per viewset and applied by the three filter backends
in `REST_FRAMEWORK`. What is worth pinning is the declaration: which fields a
caller may filter and order by, and that search reaches *both* language
columns -- an English search that silently matches nothing is the defect
ADR-0003 exists to avoid.
"""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Category, Ingredient

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

INGREDIENTS = "/api/v1/ingredients/"
CATEGORIES = "/api/v1/categories/"


@pytest.fixture
def reader(user: User, grant: Callable[[User, str], User]) -> User:
    return grant(user, "catalog.view_catalog")


def names(response: object) -> list[str]:
    return [row["name"] for row in response.json()["data"]]  # type: ignore[attr-defined]


class TestSearch:
    def test_finds_by_the_spanish_name(
        self, api: APIClient, reader: User, flour: Ingredient, olive_oil: Ingredient
    ) -> None:
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"search": "harina"})

        assert names(response) == ["Harina 000"]

    def test_search_ignores_accents(self, api: APIClient, reader: User, flour: Ingredient) -> None:
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"search": "harína"})

        assert names(response) == ["Harina 000"]

    def test_the_retired_english_column_is_not_searched(
        self, api: APIClient, reader: User, flour: Ingredient
    ) -> None:
        """One name per record: a hidden English name must not produce a hit."""
        # Through the queryset: `name_en` is added at runtime by
        # django-modeltranslation, so mypy does not see it on the model.
        Ingredient.objects.filter(pk=flour.pk).update(name_en="Bread flour")
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"search": "bread"})

        assert names(response) == []

    def test_a_search_that_matches_nothing_is_an_empty_page_not_an_error(
        self, api: APIClient, reader: User, flour: Ingredient
    ) -> None:
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"search": "zzzz"})

        assert response.status_code == 200
        assert names(response) == []
        assert response.json()["meta"]["total"] == 0


class TestFilter:
    def test_by_category(
        self,
        api: APIClient,
        reader: User,
        flour: Ingredient,
        olive_oil: Ingredient,
        category: Category,
    ) -> None:
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"category": category.pk})

        assert names(response) == ["Harina 000"]

    def test_by_base_unit(
        self, api: APIClient, reader: User, flour: Ingredient, olive_oil: Ingredient
    ) -> None:
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"base_unit": "ml"})

        assert names(response) == ["Aceite de oliva"]

    def test_by_active(self, api: APIClient, reader: User, flour: Ingredient) -> None:
        flour.active = False
        flour.save(update_fields=["active"])
        api.force_authenticate(reader)

        assert names(api.get(INGREDIENTS, {"active": "false"})) == ["Harina 000"]
        assert names(api.get(INGREDIENTS, {"active": "true"})) == []

    def test_an_unknown_filter_value_is_a_400_not_a_silent_full_list(
        self, api: APIClient, reader: User, flour: Ingredient
    ) -> None:
        """Returning everything for a bad filter hides the mistake behind data."""
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"category": "not-a-number"})

        assert response.status_code == 400
        assert response.json()["success"] is False


class TestOrdering:
    def test_by_unit_cost_ascending_and_descending(
        self,
        api: APIClient,
        reader: User,
        grant: Callable[[User, str], User],
        flour: Ingredient,
        olive_oil: Ingredient,
    ) -> None:
        api.force_authenticate(grant(reader, "inventory.view_cost"))

        assert names(api.get(INGREDIENTS, {"ordering": "current_unit_cost"})) == [
            "Harina 000",
            "Aceite de oliva",
        ]
        assert names(api.get(INGREDIENTS, {"ordering": "-current_unit_cost"})) == [
            "Aceite de oliva",
            "Harina 000",
        ]

    def test_a_field_outside_the_whitelist_is_ignored(
        self, api: APIClient, reader: User, flour: Ingredient
    ) -> None:
        """`ordering` reaches the ORM; an open list is a traversal invitation."""
        api.force_authenticate(reader)

        response = api.get(INGREDIENTS, {"ordering": "category__ingredients__current_unit_cost"})

        assert response.status_code == 200
        assert names(response) == ["Harina 000"]


class TestCategoriesList:
    def test_searches_and_orders(self, api: APIClient, reader: User, category: Category) -> None:
        Category.objects.create(name="Carnes", slug="carnes", sort_order=10)
        api.force_authenticate(reader)

        assert names(api.get(CATEGORIES, {"search": "carne"})) == ["Carnes"]
        assert names(api.get(CATEGORIES, {"ordering": "sort_order"})) == ["Carnes", "Lacteos"]


class TestQueryCount:
    """Rows must not cost queries: the prefetch in `get_queryset` is the point."""

    @staticmethod
    def _make(category: Category, count: int, offset: int = 0) -> None:
        Ingredient.objects.bulk_create(
            Ingredient(
                name=f"Ingrediente {offset + index}",
                category=category,
                base_unit="g",
                current_unit_cost=Decimal("1.0000"),
            )
            for index in range(count)
        )

    def test_a_longer_page_does_not_cost_more_queries(
        self, api: APIClient, reader: User, category: Category
    ) -> None:
        api.force_authenticate(reader)
        self._make(category, 5)
        # One warm-up: the session and user rows are fetched once per client,
        # so measuring the first request compares a cold cache with a warm one.
        api.get(INGREDIENTS)

        with CaptureQueriesContext(connection) as few:
            api.get(INGREDIENTS)

        self._make(category, 20, offset=5)

        with CaptureQueriesContext(connection) as many:
            response = api.get(INGREDIENTS)

        assert response.json()["meta"]["total"] == 25
        assert len(many) == len(few), (
            f"{len(few)} queries for 5 rows, {len(many)} for 25: "
            "something in the serializer is querying per row."
        )

    def test_the_page_stays_within_its_query_budget(
        self, api: APIClient, reader: User, category: Category, flour: Ingredient
    ) -> None:
        """A number, so a new join or a lost prefetch shows up as a failure.

        Three, once the client's auth rows are cached: the paginator's count,
        the rows themselves, and the prefetched packages.
        """
        api.force_authenticate(reader)
        api.get(INGREDIENTS)  # warm up the session and user lookups

        with CaptureQueriesContext(connection) as queries:
            api.get(INGREDIENTS)

        assert len(queries) == 3, "\n".join(q["sql"] for q in queries)
