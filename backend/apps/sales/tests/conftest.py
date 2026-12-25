from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid4, uuid5

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.permissions import ROLE_PRESETS
from apps.sales.models import ParameterValue, SaleProduct

OWNER_VALUES = {
    "burden_percent": "25",
    "kwh_price": "3.50",
    "water_price_m3": "25",
    "markup_percent": "150",
    "rounding_step": "1",
}


@pytest.fixture
def client_for(
    make_user: Callable[..., User], grant: Callable[[User, str], User]
) -> Callable[..., APIClient]:
    def _client(*permissions: str) -> APIClient:
        name = f"u{uuid4().hex[:8]}"
        user = make_user(email=f"{name}@example.com", username=name)
        for permission in permissions:
            user = grant(user, permission)
        client = APIClient()
        client.force_authenticate(user)
        return client

    return _client


@pytest.fixture
def cashier(client_for: Callable[..., APIClient]) -> APIClient:
    return client_for("sales.view_menu", "sales.create_order")


@pytest.fixture
def manager(client_for: Callable[..., APIClient]) -> APIClient:
    return client_for(
        *(
            p
            for p in ROLE_PRESETS["Gerente de Ventas"]
            if p.split(".")[1]
            in {
                "view_menu",
                "view_costing",
                "manage_costing",
                "manage_prices",
                "create_order",
                "apply_discount",
                "void_ticket",
            }
        )
    )


@pytest.fixture
def owner_values(db: None) -> None:
    for key, value in OWNER_VALUES.items():
        ParameterValue.objects.create(
            key=key, source="custom", value=Decimal(value), effective_from=dt.date(2026, 1, 1)
        )


@pytest.fixture
def margherita_body(owner_values: None, manager: APIClient) -> dict[str, Any]:
    gas = manager.post("/api/v1/costing/expense-types/", {"name": "Gas"}, format="json")
    return {
        "name": "Margherita",
        "category": "pizza",
        "batch_yield": 10,
        "labor_minutes": 60,
        "kwh": "12",
        "water_litres": "8",
        "cost_lines": [
            {"kind": "base", "basis": "unit", "description": "Masa y queso", "amount": "42.70"},
            {
                "kind": "expense",
                "basis": "batch",
                "expense_type": gas.data["data"]["id"],
                "amount": "30",
            },
        ],
    }


@pytest.fixture
def margherita(margherita_body: dict[str, Any], manager: APIClient) -> SaleProduct:
    created = manager.post("/api/v1/costing/products/", margherita_body, format="json")
    assert created.status_code == 201, created.data
    pk = created.data["data"]["id"]
    published = manager.post(
        f"/api/v1/costing/products/{pk}/publish/", {"price": "169.00"}, format="json"
    )
    assert published.status_code == 200, published.data
    return SaleProduct.objects.get(pk=pk)


@pytest.fixture
def order_body(margherita: SaleProduct) -> dict[str, Any]:
    return {
        "device_id": str(uuid4()),
        "order_type": "togo",
        "payment_method": "cash",
        "lines": [{"product": margherita.pk, "quantity": 2}],
        "expected_total": "338.00",
    }


@pytest.fixture
def place() -> Callable[..., Any]:
    def _place(client: APIClient, body: dict[str, Any], key: str | None = None) -> Any:
        """A new order each time, unless the body or the key says it is the same one."""
        order_id = body.get("id", key or str(uuid4()))
        lines = [
            {"id": str(uuid5(UUID(order_id), str(n))), **line}
            for n, line in enumerate(body["lines"])
        ]
        return client.post(
            "/api/v1/orders/",
            {"id": order_id, **body, "lines": lines},
            format="json",
            headers={"Idempotency-Key": key or str(uuid4())},
        )

    return _place
