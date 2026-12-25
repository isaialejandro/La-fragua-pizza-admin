"""From the supplier's bill to the voided ticket, each step by the role that owns it."""

from __future__ import annotations

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from io import StringIO
from typing import Any
from uuid import uuid4

import pytest
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.db import connection
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.sales.models import Device, Order

#: All nine: a `transaction=True` test starts without the values the migration seeds.
REFERENCE = {
    "iva_percent": "16",
    "daily_wage": "406.70",
    "weekly_hours": "46",
    "integration_factor": "1.0493",
    "burden_percent": "30",
    "kwh_price": "4",
    "water_price_m3": "60",
    "markup_percent": "150",
    "rounding_step": "1",
}


@pytest.fixture
def staff(make_user: Callable[..., User]) -> Callable[[str], APIClient]:
    """Somebody holding exactly one preset role, as ``seed_roles`` leaves it."""
    call_command("seed_roles", stdout=StringIO())

    def _staff(role: str) -> APIClient:
        name = f"u{uuid4().hex[:8]}"
        user = make_user(email=f"{name}@example.com", username=name)
        user.groups.add(Group.objects.get(name=role))
        client = APIClient()
        client.force_authenticate(user)
        return client

    return _staff


def send(client: APIClient, path: str, body: dict[str, Any], status: int = 201) -> Any:
    answer = client.post(
        f"/api/v1/{path}", body, format="json", HTTP_IDEMPOTENCY_KEY=body.get("id", uuid4().hex)
    )
    assert answer.status_code == status, answer.data
    return answer.data["data"]


def ticket(product: int, total: str, device: str | None = None) -> dict[str, Any]:
    return {
        "id": str(uuid4()),
        "device_id": device or str(uuid4()),
        "order_type": "togo",
        "payment_method": "cash",
        "expected_total": total,
        "lines": [{"id": str(uuid4()), "product": product, "quantity": 1}],
    }


@pytest.fixture
def on_sale(staff: Callable[[str], APIClient]) -> int:
    """test_margherita, from the bill to the menu. The figures are worked out by hand."""
    stock, manager = staff("Gerente de Inventario"), staff("Gerente de Ventas")
    category = send(stock, "categories/", {"name": "test_insumos", "slug": "test-insumos"})["id"]
    flour, cheese, box = (
        send(stock, "ingredients/", {"name": name, "category": category, "base_unit": unit})["id"]
        for name, unit in (("test_harina", "g"), ("test_queso", "g"), ("test_caja", "each"))
    )
    bought = ((flour, "25", "kg", "500"), (cheese, "5", "kg", "600"), (box, "100", "each", "500"))
    bill = {
        "supplier_name": "test_proveedor",
        "total": "1600.00",
        "lines": [
            {
                "ingredient": item,
                "qty": qty,
                "unit": unit,
                "line_total": paid,
                "expires_on": "2099-01-01",
            }
            for item, qty, unit, paid in bought
        ],
    }
    send(stock, "receipts/", bill)

    for key, value in REFERENCE.items():
        send(manager, "costing/parameters/", {"key": key, "source": "custom", "value": value})
    packing = send(manager, "costing/expense-types/", {"name": "test_empaque"})["id"]
    base = {"kind": "base", "basis": "unit"}
    product = send(
        manager,
        "costing/products/",
        {
            "name": "test_margherita",
            "category": "pizza",
            "labor_minutes": 12,
            "kwh": "1.5",
            "water_litres": "2",
            "cost_lines": [
                {**base, "ingredient": flour, "qty": "250", "entry_unit": "g"},
                {**base, "ingredient": cheese, "qty": "0.150", "entry_unit": "kg"},
                {
                    "kind": "expense",
                    "basis": "unit",
                    "expense_type": packing,
                    "ingredient": box,
                    "qty": "1",
                    "entry_unit": "each",
                },
            ],
        },
    )
    figures = product["computed"]
    # 250 g at $0.02 + 150 g at $0.12; 12 min of 406.70 x 7 / 46 x 1.0493 x 1.30 an hour;
    # 1.5 kWh at $4; 2 L at $60 a m³; one $5 box. x 2.5 x 1.16 = 147.91, rounded up.
    assert [figures[k] for k in ("base", "labor", "electricity", "water", "cost", "price")] == [
        "23.0000",
        "16.8845",
        "6.0000",
        "0.1200",
        "51.0045",
        "148.00",
    ]
    send(manager, f"costing/products/{product['id']}/publish/", {"price": "148.00"}, 200)
    return int(product["id"])


@pytest.mark.django_db
def test_a_sale_from_the_bill_to_the_void(staff: Callable[[str], APIClient], on_sale: int) -> None:
    till, manager = staff("Cajero"), staff("Gerente de Ventas")
    [product] = till.get("/api/v1/menu/").data["data"]["products"]
    assert product["price"] == "148.00"

    order = send(till, "orders/", ticket(on_sale, "148.00"))
    assert (order["folio"], order["tax"], order["total"]) == ("T1-00001", "20.41", "148.00")

    costs = f"/api/v1/orders/{order['id']}/costs/"
    assert till.get(costs).status_code == 403
    sold = manager.get(costs).data["data"]
    assert sold["lines"][0]["breakdown"]["margin"] == "76.5855"

    # A rate change moves the computed price, not the menu, the ticket or its cost.
    send(manager, "costing/parameters/", {"key": "kwh_price", "source": "custom", "value": "8"})
    listed = manager.get(f"/api/v1/costing/products/{on_sale}/").data["data"]
    assert (listed["computed"]["price"], listed["price"]) == ("166.00", "148.00")
    assert manager.get(costs).data["data"] == sold

    send(till, f"orders/{order['id']}/void/", {"note": "test"}, 403)
    voided = send(manager, f"orders/{order['id']}/void/", {"note": "Cobrada dos veces"}, 200)
    assert voided["void"]["reason"] == "Cobrada dos veces"
    assert voided["total"] == "148.00"
    assert manager.get(costs).data["data"] == sold


def _at_once(calls: list[tuple[APIClient, dict[str, Any]]]) -> list[Any]:
    def post(call: tuple[APIClient, dict[str, Any]]) -> Any:
        client, body = call
        try:
            return client.post(
                "/api/v1/orders/", body, format="json", HTTP_IDEMPOTENCY_KEY=body["id"]
            )
        finally:
            connection.close()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(post, calls))


@pytest.mark.django_db(transaction=True)
def test_tills_selling_at_once_never_share_or_skip_a_folio(
    staff: Callable[[str], APIClient], on_sale: int
) -> None:
    devices = [str(uuid4()) for _ in range(4)]
    calls = [(staff("Cajero"), ticket(on_sale, "148.00", d)) for d in devices * 3]

    answers = _at_once(calls)

    assert [a.status_code for a in answers] == [201] * 12
    assert sorted(Order.objects.values_list("folio", flat=True)) == [
        f"T{device}-{count:05d}" for device in range(1, 5) for count in range(1, 4)
    ]


@pytest.mark.django_db(transaction=True)
def test_a_ticket_sent_many_times_at_once_sells_once(
    staff: Callable[[str], APIClient], on_sale: int
) -> None:
    till, body = staff("Cajero"), ticket(on_sale, "148.00")

    answers = _at_once([(till, body)] * 8)

    assert {a.data["data"]["folio"] for a in answers} == {"T1-00001"}
    assert Order.objects.get().total == Decimal("148.00")
    assert Device.objects.get().last_folio == 1
