"""Taking an order, and what stays frozen in it."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any
from uuid import uuid4

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.sales.models import (
    Device,
    HistoryIsAppendOnly,
    MenuOption,
    Order,
    OrderLine,
    OrderLineCost,
    OrderVoid,
    SaleProduct,
)

pytestmark = [pytest.mark.django_db, pytest.mark.integration, pytest.mark.usefixtures("in_english")]

Place = Callable[..., Any]
SAME = "0d0f7a52-7f0e-4a35-9d3a-0c4f6a0b1c2d"


def test_the_menu_holds_exactly_these_fields(cashier: APIClient, margherita: SaleProduct) -> None:
    data = cashier.get("/api/v1/menu/").data["data"]

    assert set(data) == {"iva_percent", "products", "options"}
    assert set(data["products"][0]) == {"id", "name", "category", "price", "available"}
    assert set(data["options"][0]) == {"id", "category", "kind", "name", "price"}


def test_an_unpublished_product_is_not_on_the_menu(manager: APIClient, cashier: APIClient) -> None:
    body = {"name": "Nueva", "category": "pizza"}
    manager.post("/api/v1/costing/products/", body, format="json")

    assert cashier.get("/api/v1/menu/").data["data"]["products"] == []


def test_the_server_prices_the_order(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    created = place(cashier, order_body)

    assert created.status_code == 201, created.data
    data = created.data["data"]
    assert (data["subtotal"], data["tax"], data["total"]) == ("338.00", "46.62", "338.00")
    assert data["iva_percent"] == "16.00"
    assert data["folio"] == "T1-00001"


def test_an_order_never_carries_a_cost(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    created = place(cashier, order_body).data["data"]
    detail = cashier.get(f"/api/v1/orders/{created['id']}/").data["data"]
    listed = cashier.get("/api/v1/orders/").data["data"][0]

    for data in (created, detail, listed):
        assert set(data) == {
            "id",
            "folio",
            "business_date",
            "occurred_at",
            "order_type",
            "table",
            "customer_name",
            "address",
            "kitchen_note",
            "payment_method",
            "iva_percent",
            "discount_percent",
            "tip_percent",
            "subtotal",
            "discount",
            "tax",
            "tip",
            "total",
            "lines",
            "void",
        }
        assert set(data["lines"][0]) == {
            "id",
            "name",
            "options",
            "note",
            "unit_price",
            "quantity",
        }
    assert cashier.get(f"/api/v1/orders/{created['id']}/costs/").status_code == 403


def test_costs_and_tax_stay_as_they_were_sold(
    manager: APIClient, margherita: SaleProduct, order_body: dict[str, Any], place: Place
) -> None:
    order = place(manager, order_body).data["data"]
    url = f"/api/v1/orders/{order['id']}/"
    before = (manager.get(url).data["data"], manager.get(f"{url}costs/").data["data"])
    assert before[1]["lines"][0]["breakdown"]["cost"] == "58.0375"

    for key, value in (("daily_wage", "900"), ("iva_percent", "8")):
        body = {"key": key, "source": "custom", "value": value}
        assert manager.post("/api/v1/costing/parameters/", body, format="json").status_code == 201
    product = f"/api/v1/costing/products/{margherita.pk}/"
    manager.patch(product, {"name": "Otra", "cost_lines": []}, format="json")

    assert (manager.get(url).data["data"], manager.get(f"{url}costs/").data["data"]) == before


def test_options_are_priced_by_the_server(
    manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    MenuOption.objects.filter(name="Queso extra").update(cost="9.50")
    chosen = MenuOption.objects.filter(name__in=["Grande", "Queso extra"])
    order_body["lines"][0] |= {"options": [o.pk for o in chosen], "quantity": 1}

    order = place(manager, order_body | {"expected_total": "254.00"})

    assert order.status_code == 201, order.data
    assert order.data["data"]["lines"][0]["unit_price"] == "254.00"
    costs = manager.get(f"/api/v1/orders/{order.data['data']['id']}/costs/").data["data"]
    assert costs["lines"][0]["breakdown"]["cost"] == "67.5375"


def test_a_stale_total_is_refused_and_saves_nothing(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    assert place(cashier, order_body | {"expected_total": "298.00"}).status_code == 409
    assert not Order.objects.exists()


def test_a_repeated_request_registers_one_order(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    first, second = (place(cashier, order_body, key=SAME) for _ in range(2))

    assert first.data["data"]["id"] == second.data["data"]["id"]
    assert Order.objects.count() == 1


def test_a_discount_needs_its_permission(
    cashier: APIClient, manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    body = order_body | {"discount_percent": 10, "expected_total": "304.20"}

    assert place(cashier, body).status_code == 403
    assert place(manager, body).status_code == 201


@pytest.mark.parametrize(
    "change",
    [
        {"order_type": "table"},
        {"order_type": "delivery"},
        {"discount_percent": 31},
        {"lines": []},
        {"expected_total": None},
    ],
)
def test_an_incomplete_order_is_refused(
    manager: APIClient, order_body: dict[str, Any], place: Place, change: dict[str, Any]
) -> None:
    assert place(manager, order_body | change).status_code == 400


def test_options_must_fit_the_product(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    sizes = list(MenuOption.objects.filter(kind="size").values_list("pk", flat=True))
    other = MenuOption.objects.create(category="drink", kind="extra", name="Limón", price=1, cost=0)

    for options in (sizes, [sizes[0], sizes[0]], [other.pk]):
        order_body["lines"][0]["options"] = options
        assert place(cashier, order_body).status_code == 400


@pytest.mark.parametrize("change", [{"available": False}, {"active": False}])
def test_what_is_not_on_sale_cannot_be_ordered(
    cashier: APIClient,
    margherita: SaleProduct,
    order_body: dict[str, Any],
    place: Place,
    change: dict[str, bool],
) -> None:
    SaleProduct.objects.filter(pk=margherita.pk).update(**change)

    assert place(cashier, order_body).status_code == 400


def test_a_sale_goes_through_without_costs_when_a_parameter_is_missing(
    manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    body = {"key": "burden_percent", "source": "custom", "value": None}
    manager.post("/api/v1/costing/parameters/", body, format="json")

    order = place(manager, order_body)

    assert order.status_code == 201
    costs = manager.get(f"/api/v1/orders/{order.data['data']['id']}/costs/").data["data"]
    assert costs["lines"][0]["breakdown"] is None


def test_an_order_cannot_be_edited_or_deleted(
    manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    pk = place(manager, order_body).data["data"]["id"]

    assert manager.patch(f"/api/v1/orders/{pk}/", {}, format="json").status_code in (403, 405)
    assert manager.delete(f"/api/v1/orders/{pk}/").status_code in (403, 405)
    assert str(OrderLine.objects.get()) == "2 x Margherita"
    assert str(OrderLineCost.objects.get()) == "2 x Margherita"
    assert str(Order.objects.get(pk=pk)) == "T1-00001"


def test_nothing_is_open_to_a_stranger(
    client_for: Callable[..., APIClient], order_body: dict[str, Any], place: Place
) -> None:
    stranger = client_for()

    assert stranger.get("/api/v1/menu/").status_code == 403
    assert stranger.get("/api/v1/orders/").status_code == 403
    assert place(stranger, order_body).status_code == 403


# ── identity and folios ───────────────────────────────────────────────────


def test_the_client_names_the_order_and_its_lines(
    cashier: APIClient, margherita: SaleProduct, order_body: dict[str, Any], place: Place
) -> None:
    ids = [str(uuid4()) for _ in range(3)]
    lines = [{"id": pk, "product": margherita.pk, "quantity": 1} for pk in ids[1:]]

    data = place(cashier, order_body | {"id": ids[0], "lines": lines}).data["data"]

    assert [data["id"], *(line["id"] for line in data["lines"])] == ids


def test_each_device_counts_its_own_folios(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    other = order_body | {"device_id": str(uuid4())}

    folios = [
        place(cashier, body).data["data"]["folio"]
        for body in (order_body, other, order_body, other)
    ]

    assert folios == ["T1-00001", "T2-00001", "T1-00002", "T2-00002"]


def test_a_refused_order_uses_no_folio_and_no_device_number(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    assert place(cashier, order_body | {"expected_total": "1.00"}).status_code == 409

    assert not Device.objects.exists()
    assert place(cashier, order_body).data["data"]["folio"] == "T1-00001"


def test_an_order_id_is_used_once(
    cashier: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    body = order_body | {"id": SAME}

    assert place(cashier, body).status_code == 201
    assert place(cashier, body).status_code == 409
    assert Order.objects.count() == 1


# ── voids ─────────────────────────────────────────────────────────────────


def void(client: APIClient, pk: str, note: str = "Se cobró dos veces", key: str = "") -> Any:
    return client.post(
        f"/api/v1/orders/{pk}/void/",
        {"note": note},
        format="json",
        headers={"Idempotency-Key": key or str(uuid4())},
    )


def test_a_void_says_who_when_and_why_and_changes_no_figure(
    manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    before = place(manager, order_body).data["data"]
    costs = manager.get(f"/api/v1/orders/{before['id']}/costs/").data["data"]

    answer = void(manager, before["id"])

    assert answer.status_code == 200, answer.data
    after = manager.get(f"/api/v1/orders/{before['id']}/").data["data"]
    assert after == answer.data["data"]
    assert after["void"]["reason"] == "Se cobró dos veces"
    assert after["void"]["voided_by_name"]
    assert after["void"]["voided_at"]
    assert before["void"] is None
    assert {**after, "void": None} == before
    assert manager.get(f"/api/v1/orders/{before['id']}/costs/").data["data"] == costs


def test_a_void_happens_once(manager: APIClient, order_body: dict[str, Any], place: Place) -> None:
    pk = place(manager, order_body).data["data"]["id"]

    assert void(manager, pk, key="one").status_code == 200
    assert void(manager, pk, key="one").status_code == 200
    assert void(manager, pk).status_code == 409
    assert str(OrderVoid.objects.get()) == "T1-00001: Se cobró dos veces"
    with pytest.raises(HistoryIsAppendOnly):
        OrderVoid.objects.get().delete()


@pytest.mark.parametrize("note", ["", "   ", "x" * 201])
def test_a_void_needs_a_reason(
    manager: APIClient, order_body: dict[str, Any], place: Place, note: str
) -> None:
    pk = place(manager, order_body).data["data"]["id"]

    assert void(manager, pk, note).status_code == 400
    assert not OrderVoid.objects.exists()


def test_a_cashier_cannot_void_but_sees_the_void(
    cashier: APIClient, manager: APIClient, order_body: dict[str, Any], place: Place
) -> None:
    pk = place(cashier, order_body).data["data"]["id"]

    assert void(cashier, pk).status_code == 403
    void(manager, pk)
    seen = cashier.get(f"/api/v1/orders/{pk}/").data["data"]["void"]
    assert set(seen) == {"reason", "business_date", "voided_at", "voided_by_name"}


# ── the list ──────────────────────────────────────────────────────────────


@pytest.fixture
def three(manager: APIClient, order_body: dict[str, Any], place: Place) -> None:
    """Ana's table, Peña's delivery (voided) and one to go with no name, in that order."""
    table = {"order_type": "table", "table": "7", "customer_name": "Ana"}
    delivery = {"order_type": "delivery", "address": "Calle 1", "customer_name": "Peña"}
    place(manager, order_body | table)
    voided = place(manager, order_body | delivery | {"payment_method": "card"})
    void(manager, voided.data["data"]["id"])
    place(manager, order_body)


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ({}, ["T1-00003", "T1-00002", "T1-00001"]),
        ({"ordering": "occurred_at"}, ["T1-00001", "T1-00002", "T1-00003"]),
        ({"search": "pena"}, ["T1-00002"]),
        ({"search": "00003"}, ["T1-00003"]),
        ({"filter": "voided:is:true"}, ["T1-00002"]),
        ({"filter": "voided:is:false"}, ["T1-00003", "T1-00001"]),
        ({"filter": "order_type:in:table,togo"}, ["T1-00003", "T1-00001"]),
        ({"filter": "payment_method:in:card"}, ["T1-00002"]),
        ({"filter": "customer_name:empty:"}, ["T1-00003"]),
        ({"filter": "business_date:preset:today"}, ["T1-00003", "T1-00002", "T1-00001"]),
        ({"filter": "business_date:range:,2020-01-01"}, []),
        ({"page_size": 1, "page": 2}, ["T1-00002"]),
    ],
)
def test_the_server_searches_filters_and_sorts_orders(
    cashier: APIClient, three: None, query: dict[str, Any], expected: list[str]
) -> None:
    rows = cashier.get("/api/v1/orders/", query).data["data"]

    assert [row["folio"] for row in rows] == expected


@pytest.mark.parametrize("condition", ["total:eq:1", "business_date:preset:someday", "actor:in:1"])
def test_the_order_list_refuses_other_filters(cashier: APIClient, condition: str) -> None:
    assert cashier.get("/api/v1/orders/", {"filter": condition}).status_code == 400


def test_the_order_list_costs_the_same_queries_however_long(
    cashier: APIClient, three: None
) -> None:
    def ask(size: int) -> int:
        with CaptureQueriesContext(connection) as queries:
            rows = cashier.get("/api/v1/orders/", {"page_size": size}).data["data"]
        assert len(rows) == size
        return len(queries)

    ask(1)  # The first request also reads the caller's permissions.
    assert ask(1) == ask(3)
