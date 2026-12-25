"""The stock list at volume: every row reachable, filtered and searched on the server."""

from __future__ import annotations

from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from django.db import connection
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Category, Ingredient
from apps.inventory import services
from apps.inventory.models import StockMovement

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

STOCK = "/api/v1/stock/"


@pytest.fixture
def reader(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    api.force_authenticate(grant(user, "inventory.view_stock"))
    return api


def make(category: Category, name: str, on_hand: int, actor: User) -> Ingredient:
    row = Ingredient.objects.create(
        name=name,
        category=category,
        base_unit="g",
        min_on_hand_base=Decimal(10),
        par_qty_base=Decimal(20),
    )
    if on_hand:
        StockMovement.objects.create(
            ingredient=row,
            delta_base=Decimal(on_hand),
            movement_type=StockMovement.Type.CORRECTION,
            actor=actor,
            occurred_at="2026-01-01T12:00:00Z",
            business_date="2026-01-01",
        )
    return row


def names(response: Any) -> list[str]:
    return [row["ingredient_name"] for row in response.json()["data"]]


@pytest.fixture
def shelves(category: Category, user: User) -> None:
    for name, on_hand in (("Jalapeño", 0), ("Queso", 5), ("Harina", 15), ("Sal", 30)):
        make(category, name, on_hand, user)


@pytest.mark.parametrize(
    ("status", "expected"),
    [("out", "Jalapeño"), ("low", "Queso"), ("below_par", "Harina"), ("ok", "Sal")],
)
def test_filters_by_the_status_each_row_shows(
    reader: APIClient, shelves: None, status: str, expected: str
) -> None:
    response = reader.get(STOCK, {"status": status})

    assert names(response) == [expected]
    assert response.json()["data"][0]["status"] == status


def test_refuses_a_status_that_does_not_exist(reader: APIClient, shelves: None) -> None:
    assert reader.get(STOCK, {"status": "gone"}).status_code == 400


def test_the_summary_counts_the_whole_stockroom(reader: APIClient, shelves: None) -> None:
    response = reader.get(f"{STOCK}summary/", {"status": "ok"})

    assert response.json()["data"] == {"out": 1, "low": 1, "below_par": 1, "ok": 1}


def test_the_summary_needs_view_stock(api: APIClient, user: User) -> None:
    api.force_authenticate(user)

    assert api.get(f"{STOCK}summary/").status_code == 403


@pytest.mark.parametrize("term", ["jal", "jalapeno", "PEÑO"])
def test_search_ignores_case_and_accents(reader: APIClient, shelves: None, term: str) -> None:
    assert names(reader.get(STOCK, {"search": term})) == ["Jalapeño"]


def test_search_starts_at_three_characters_and_takes_wildcards_literally(
    reader: APIClient, shelves: None
) -> None:
    assert len(names(reader.get(STOCK, {"search": "ja"}))) == 4
    assert names(reader.get(STOCK, {"search": "%%%"})) == []


def test_search_can_use_the_trigram_index(category: Category, user: User) -> None:
    make(category, "Jalapeño", 0, user)
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL enable_seqscan = off")
    plan = Ingredient.objects.filter(name_es__fold="peño").explain()

    assert "catalog_ingredient_name_trgm" in plan


def test_every_one_of_ten_thousand_rows_is_reachable(reader: APIClient, category: Category) -> None:
    Ingredient.objects.bulk_create(
        [
            Ingredient(name_es=f"Item {n:05d}", category=category, base_unit="g", id=n + 1)
            for n in range(10_000)
        ]
    )
    seen: set[int] = set()
    for page in range(1, 51):
        query = f"?page={page}&page_size=200&ordering=on_hand"
        body = reader.get(STOCK + query).json()
        seen.update(row["id"] for row in body["data"])

    # Every row ties on zero stock, so only a tie-break keeps pages from overlapping.
    assert body["meta"]["total"] == len(seen) == 10_000


def test_sorts_by_what_is_on_hand(reader: APIClient, shelves: None) -> None:
    assert names(reader.get(STOCK, {"ordering": "-on_hand"})) == [
        "Sal",
        "Harina",
        "Queso",
        "Jalapeño",
    ]


def test_the_sql_status_agrees_with_the_rule(category: Category, user: User) -> None:
    for n, on_hand in enumerate((0, 1, 9, 10, 19, 20, 21)):
        make(category, f"Row {n}", on_hand, user)

    for row in services.with_status(services.tracked_stock()):
        assert row.status == services.stock_status(  # type: ignore[attr-defined]
            row.on_hand,  # type: ignore[attr-defined]
            minimum=row.min_on_hand_base,
            par=row.par_qty_base,
        )
