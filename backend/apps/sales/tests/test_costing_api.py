"""Parameters, products and publishing, over HTTP."""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import Ingredient
from apps.core.business_date import current_business_date
from apps.sales.models import (
    ExpenseType,
    HistoryIsAppendOnly,
    MenuOption,
    ParameterValue,
    PricePublication,
    SaleProduct,
)

pytestmark = [pytest.mark.django_db, pytest.mark.integration, pytest.mark.usefixtures("in_english")]

PRODUCTS = "/api/v1/costing/products/"
PARAMETERS = "/api/v1/costing/parameters/"


def _parameter(client: APIClient, key: str) -> dict[str, Any]:
    rows = client.get(PARAMETERS).data["data"]
    return next(row for row in rows if row["key"] == key)


def _set(client: APIClient, key: str, value: str | None, **extra: Any) -> Any:
    body = {"key": key, "source": "custom", "value": value, **extra}
    return client.post(PARAMETERS, body, format="json")


# --- Parameters ----------------------------------------------------------


def test_iva_is_16_until_an_admin_adjusts_it_and_clearing_goes_back(manager: APIClient) -> None:
    assert _parameter(manager, "iva_percent")["value"] == "16.0000"

    assert _set(manager, "iva_percent", "8").status_code == 201
    adjusted = _parameter(manager, "iva_percent")
    assert (adjusted["value"], adjusted["source"]) == ("8.0000", "custom")

    assert _set(manager, "iva_percent", None).status_code == 201
    restored = _parameter(manager, "iva_percent")
    assert (restored["value"], restored["source"]) == ("16.0000", "default")


def test_values_nobody_can_default_are_reported_missing(manager: APIClient) -> None:
    assert _parameter(manager, "burden_percent")["value"] is None
    assert _parameter(manager, "daily_wage")["value"] == "406.7000"


def test_a_future_value_waits_for_its_day(manager: APIClient) -> None:
    tomorrow = current_business_date() + dt.timedelta(days=1)

    assert _set(manager, "iva_percent", "10", effective_from=tomorrow).status_code == 201

    assert _parameter(manager, "iva_percent")["value"] == "16.0000"


@pytest.mark.parametrize(
    "body",
    [
        {"key": "iva_percent", "source": "custom", "value": "101"},
        {"key": "iva_percent", "source": "custom", "value": "-1"},
        {"key": "weekly_hours", "source": "custom", "value": "0"},
        {"key": "rounding_step", "source": "custom", "value": "0"},
        {"key": "iva_percent", "source": "default", "value": None},
        {"key": "iva_percent", "source": "custom", "value": "8", "effective_from": "2020-01-01"},
        {"key": "invented", "source": "custom", "value": "8"},
    ],
)
def test_a_bad_parameter_is_refused(manager: APIClient, body: dict[str, Any]) -> None:
    assert manager.post(PARAMETERS, body, format="json").status_code == 400


def test_history_keeps_every_value(manager: APIClient) -> None:
    _set(manager, "iva_percent", "8")

    rows = manager.get(f"{PARAMETERS}history/?key=iva_percent").data["data"]

    assert [row["value"] for row in rows] == ["8.0000", "16.0000"]


def test_history_cannot_be_rewritten() -> None:
    row = ParameterValue.objects.first()
    assert row is not None
    with pytest.raises(HistoryIsAppendOnly):
        row.save()
    with pytest.raises(HistoryIsAppendOnly):
        row.delete()
    with pytest.raises(HistoryIsAppendOnly):
        ParameterValue.objects.update(value=1)
    with pytest.raises(HistoryIsAppendOnly):
        ParameterValue.objects.all().delete()


# --- Products ------------------------------------------------------------


def test_a_product_shows_its_itemised_cost(manager: APIClient, margherita: SaleProduct) -> None:
    data = manager.get(f"{PRODUCTS}{margherita.pk}/").data["data"]

    assert data["price"] == "169.00"
    assert data["computed"]["cost"] == "58.0375"
    assert data["computed"]["labor"] == "8.1175"
    assert data["computed"]["expenses"] == [{"description": "Gas", "amount": "3.0000"}]
    assert data["cost_lines"][1]["name"] == "Gas"


def test_computed_is_null_while_a_parameter_is_missing(manager: APIClient) -> None:
    created = manager.post(PRODUCTS, {"name": "Agua", "category": "drink"}, format="json")

    assert created.data["data"]["computed"] is None
    refused = manager.post(
        f"{PRODUCTS}{created.data['data']['id']}/publish/", {"price": "10.00"}, format="json"
    )
    assert refused.status_code == 409


def test_an_ingredient_line_follows_the_current_cost(
    manager: APIClient, flour: Ingredient, owner_values: None
) -> None:
    Ingredient.objects.filter(pk=flour.pk).update(current_unit_cost=Decimal("0.02"))
    line = {
        "kind": "base",
        "basis": "unit",
        "ingredient": flour.pk,
        "qty": "0.25",
        "entry_unit": "kg",
    }
    body = {"name": "Focaccia", "category": "starter", "cost_lines": [line]}

    created = manager.post(PRODUCTS, body, format="json").data["data"]
    assert created["cost_lines"][0]["qty_base"] == "250.000"
    assert created["computed"]["base"] == "5.0000"

    Ingredient.objects.filter(pk=flour.pk).update(current_unit_cost=Decimal("0.04"))
    again = manager.get(f"{PRODUCTS}{created['id']}/").data["data"]
    assert again["computed"]["base"] == "10.0000"


@pytest.mark.parametrize(
    "line",
    [
        {"basis": "unit", "amount": "1"},
        {"kind": "expense", "basis": "unit", "amount": "1"},
        {"kind": "base", "basis": "unit", "description": "x"},
        {"kind": "base", "basis": "unit", "amount": "1"},
        {"kind": "base", "basis": "unit", "description": "x", "amount": "-1"},
        {"kind": "base", "basis": "unit", "ingredient": "FLOUR"},
        {"kind": "base", "basis": "unit", "ingredient": "FLOUR", "qty": "1", "entry_unit": "each"},
        {
            "kind": "base",
            "basis": "unit",
            "ingredient": "FLOUR",
            "qty": "0.001",
            "entry_unit": "mg",
        },
    ],
)
def test_a_bad_cost_line_is_refused(
    manager: APIClient, flour: Ingredient, line: dict[str, Any]
) -> None:
    line = {k: flour.pk if v == "FLOUR" else v for k, v in line.items()}
    body = {"name": "X", "category": "pizza", "cost_lines": [line]}

    assert manager.post(PRODUCTS, body, format="json").status_code == 400


@pytest.mark.parametrize("change", [{"batch_yield": 0}, {"kwh": "-1"}, {"name": "MARGHERITA"}])
def test_a_bad_product_is_refused(
    manager: APIClient, margherita: SaleProduct, change: dict[str, Any]
) -> None:
    body = {"name": "Otra", "category": "pizza", **change}

    assert manager.post(PRODUCTS, body, format="json").status_code == 400


def test_retired_records_stay_but_are_not_chosen_again(
    manager: APIClient, margherita: SaleProduct, flour: Ingredient, margherita_body: dict[str, Any]
) -> None:
    ExpenseType.objects.update(active=False)
    Ingredient.objects.filter(pk=flour.pk).update(active=False)
    url = f"{PRODUCTS}{margherita.pk}/"
    lines = margherita_body["cost_lines"]

    assert manager.patch(url, {"cost_lines": lines}, format="json").status_code == 200
    with_flour = [
        *lines,
        {"kind": "base", "basis": "unit", "ingredient": flour.pk, "qty": "1", "entry_unit": "g"},
    ]
    assert manager.patch(url, {"cost_lines": with_flour}, format="json").status_code == 400
    fresh = {"name": "Nueva", "category": "pizza", "cost_lines": lines[1:]}
    assert manager.post(PRODUCTS, fresh, format="json").status_code == 400
    preview = manager.post(f"{PRODUCTS}preview/", {"cost_lines": lines}, format="json")
    assert preview.status_code == 200


def test_preview_computes_and_stores_nothing(
    manager: APIClient, margherita_body: dict[str, Any]
) -> None:
    del margherita_body["name"]

    data = manager.post(f"{PRODUCTS}preview/", margherita_body, format="json").data["data"]

    assert data["computed"]["price"] == "169.00"
    assert not SaleProduct.objects.exists()


def test_preview_is_null_while_a_parameter_is_missing(manager: APIClient) -> None:
    answer = manager.post(f"{PRODUCTS}preview/", {"name": "Agua"}, format="json")

    assert answer.data["data"] == {"computed": None}


def test_a_name_may_be_kept_when_editing(manager: APIClient, margherita: SaleProduct) -> None:
    url = f"{PRODUCTS}{margherita.pk}/"

    edited = manager.patch(url, {"name": "Margherita", "available": False}, format="json")

    assert edited.status_code == 200
    assert len(edited.data["data"]["cost_lines"]) == 2


# --- Publishing ----------------------------------------------------------


def test_only_publishing_moves_the_menu_price(manager: APIClient, margherita: SaleProduct) -> None:
    def menu_price() -> str:
        return str(manager.get("/api/v1/menu/").data["data"]["products"][0]["price"])

    _set(manager, "daily_wage", "900")
    computed = manager.get(f"{PRODUCTS}{margherita.pk}/").data["data"]["computed"]["price"]
    assert computed != "169.00"
    assert menu_price() == "169.00"

    url = f"{PRODUCTS}{margherita.pk}/publish/"
    assert manager.post(url, {"price": "169.00"}, format="json").status_code == 409
    assert manager.post(url, {"price": computed}, format="json").status_code == 200
    assert menu_price() == computed
    assert PricePublication.objects.count() == 2


def test_a_price_of_zero_is_not_published(manager: APIClient, owner_values: None) -> None:
    created = manager.post(PRODUCTS, {"name": "Nada", "category": "drink"}, format="json")

    url = f"{PRODUCTS}{created.data['data']['id']}/publish/"

    assert manager.post(url, {"price": "0.00"}, format="json").status_code == 409


# --- Who may do what -----------------------------------------------------


def test_a_cashier_reaches_no_cost(cashier: APIClient, margherita: SaleProduct) -> None:
    option = MenuOption.objects.first()
    assert option is not None
    reads = [
        PRODUCTS,
        f"{PRODUCTS}{margherita.pk}/",
        PARAMETERS,
        f"{PARAMETERS}history/",
        "/api/v1/costing/options/",
        f"/api/v1/costing/options/{option.pk}/",
        "/api/v1/costing/expense-types/",
    ]
    writes = [
        PRODUCTS,
        f"{PRODUCTS}preview/",
        f"{PRODUCTS}{margherita.pk}/publish/",
        PARAMETERS,
        "/api/v1/costing/options/",
        "/api/v1/costing/expense-types/",
    ]

    assert {cashier.get(url).status_code for url in reads} == {403}
    assert {cashier.post(url, {}, format="json").status_code for url in writes} == {403}


def test_seeing_costs_is_not_editing_or_publishing(
    client_for: Callable[..., APIClient], margherita: SaleProduct
) -> None:
    viewer = client_for("sales.view_costing")
    url = f"{PRODUCTS}{margherita.pk}/"

    assert viewer.get(url).status_code == 200
    assert viewer.patch(url, {"name": "Y"}, format="json").status_code == 403
    assert viewer.post(f"{url}publish/", {"price": "1"}, format="json").status_code == 403
    assert _set(viewer, "iva_percent", "8").status_code == 403


def test_editing_or_publishing_without_seeing_costs_is_refused(
    client_for: Callable[..., APIClient], margherita: SaleProduct
) -> None:
    """Every one of these answers carries costs, so the write permission is not enough."""
    blind = client_for("sales.manage_costing", "sales.manage_prices")
    option = MenuOption.objects.first()
    assert option is not None
    url = f"{PRODUCTS}{margherita.pk}/"

    assert blind.patch(url, {}, format="json").status_code == 403
    assert blind.post(f"{url}publish/", {"price": "169.00"}, format="json").status_code == 403
    assert (
        blind.patch(f"/api/v1/costing/options/{option.pk}/", {}, format="json").status_code == 403
    )
    assert _set(blind, "iva_percent", "8").status_code == 403


def test_a_repeated_option_name_is_a_field_error(manager: APIClient) -> None:
    url = "/api/v1/costing/options/"
    tocino = MenuOption.objects.get(name="Tocino")
    body = {"category": "pizza", "kind": "extra", "name": "TOCINO", "price": "1", "cost": "1"}

    answer = manager.post(url, body, format="json")

    assert answer.status_code == 400
    assert "name" in answer.data["error"]["details"]
    assert manager.post(url, {**body, "kind": "size"}, format="json").status_code == 201
    assert manager.patch(f"{url}{tocino.pk}/", {"cost": "9"}, format="json").status_code == 200


def test_expense_type_names_are_unique(manager: APIClient) -> None:
    url = "/api/v1/costing/expense-types/"

    assert manager.post(url, {"name": "Renta"}, format="json").status_code == 201
    assert manager.post(url, {"name": "renta"}, format="json").status_code == 400


def test_records_name_themselves(margherita: SaleProduct) -> None:
    line = margherita.cost_lines.last()
    publication = margherita.prices.first()
    option = MenuOption.objects.get(name="Tocino")
    parameter = ParameterValue.objects.filter(key="iva_percent").first()

    assert [str(x) for x in (margherita, line, publication, option, parameter)] == [
        "Margherita",
        "Gas",
        "Margherita: 169.00",
        "Tocino",
        "iva_percent default 2014-01-01",
    ]
    assert str(ExpenseType.objects.get()) == "Gas"


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ({}, ["Agua", "Jalapeña", "Margherita"]),
        ({"ordering": "-name"}, ["Margherita", "Jalapeña", "Agua"]),
        ({"ordering": "price"}, ["Margherita", "Agua", "Jalapeña"]),
        ({"ordering": "-price"}, ["Margherita", "Agua", "Jalapeña"]),
        ({"search": "JALAPENA"}, ["Jalapeña"]),
        ({"filter": "category:in:drink"}, ["Agua"]),
        ({"filter": "active:is:false"}, ["Jalapeña"]),
        ({"filter": "name:contains:marg"}, ["Margherita"]),
    ],
)
def test_the_server_searches_filters_and_sorts_products(
    manager: APIClient, margherita: SaleProduct, query: dict[str, str], expected: list[str]
) -> None:
    SaleProduct.objects.create(name="Agua", category="drink")
    SaleProduct.objects.create(name="Jalapeña", category="pizza", active=False)

    rows = manager.get("/api/v1/costing/products/", query).data["data"]

    assert [row["name"] for row in rows] == expected
