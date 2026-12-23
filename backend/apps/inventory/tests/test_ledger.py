"""The ledger: append-only movements, computed balances, reversals (ADR-0001)."""

from __future__ import annotations

import datetime as dt
import importlib
import uuid
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from django.apps import apps
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient
from apps.core.business_date import business_date_for
from apps.inventory.models import LedgerIsAppendOnly, StockLot, StockMovement

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

LOTS = "/api/v1/stock-lots/"
STOCK = "/api/v1/stock/"
MOVEMENTS = "/api/v1/stock-movements/"

# The module name starts with a digit, so it cannot be imported with `import`.
backfill = importlib.import_module("apps.inventory.migrations.0003_opening_movements")


def day(offset: int) -> dt.date:
    return business_date_for(timezone.now()) + dt.timedelta(days=offset)


@pytest.fixture
def keeper(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    for code in ("view_stock", "view_cost", "register_purchase", "adjust_stock"):
        user = grant(user, f"inventory.{code}")
    api.force_authenticate(user)
    return api


def receive(api: APIClient, ingredient: Ingredient, qty: str = "2", **extra: Any) -> int:
    payload = {"ingredient": ingredient.pk, "qty": qty, "unit": "kg", "expires_on": str(day(30))}
    response = api.post(
        LOTS, payload | extra, format="json", HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4())
    )
    assert response.status_code == 201, response.json()
    return int(response.json()["data"]["id"])


def on_hand(api: APIClient, ingredient: Ingredient) -> str:
    return str(api.get(f"{STOCK}{ingredient.pk}/").json()["data"]["on_hand"])


def reverse(api: APIClient, movement: StockMovement, note: str = "typo") -> Any:
    return api.post(
        f"{MOVEMENTS}{movement.pk}/reverse/",
        {"note": note},
        format="json",
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )


def test_a_new_lot_writes_one_movement_and_the_balance_is_their_sum(
    keeper: APIClient, flour: Ingredient
) -> None:
    receive(keeper, flour, "2")
    receive(keeper, flour, "0.5")

    movement = StockMovement.objects.order_by("pk").first()
    assert movement is not None
    assert (movement.delta_base, movement.movement_type) == (Decimal("2000"), "purchase_receive")
    assert movement.unit_cost_base == Decimal("0.028")
    assert movement.business_date == day(0)
    assert on_hand(keeper, flour) == "2500.000"
    lots = keeper.get(LOTS).json()["data"]
    assert sorted(lot["remaining"] for lot in lots) == ["2000.000", "500.000"]


@pytest.mark.parametrize(
    ("qty", "status"),
    [(None, "out"), ("5", "low"), ("20", "below_par"), ("50", "ok")],
)
def test_the_par_status_follows_the_balance(
    qty: str | None, status: str, keeper: APIClient, flour: Ingredient
) -> None:
    if qty:
        receive(keeper, flour, qty)

    row = keeper.get(f"{STOCK}{flour.pk}/").json()["data"]

    assert row["status"] == status


def test_the_overview_leaves_out_untracked_and_idle_retired_ingredients(
    keeper: APIClient, flour: Ingredient
) -> None:
    Ingredient.objects.create(name="Agua", base_unit="ml", is_tracked=False)
    Ingredient.objects.create(name="Viejo", base_unit="g", active=False)

    rows = keeper.get(STOCK).json()["data"]

    assert [row["ingredient_name"] for row in rows] == ["Harina 000"]


def test_movements_cannot_be_changed_or_removed(keeper: APIClient, flour: Ingredient) -> None:
    receive(keeper, flour)
    movement = StockMovement.objects.get()
    movement.note = "rewritten"

    with pytest.raises(LedgerIsAppendOnly):
        movement.save()
    with pytest.raises(LedgerIsAppendOnly):
        movement.delete()
    with pytest.raises(LedgerIsAppendOnly):
        StockMovement.objects.update(delta_base=Decimal(1))
    with pytest.raises(LedgerIsAppendOnly):
        StockMovement.objects.all().delete()


def test_a_reversal_appends_the_opposite_and_only_once(
    keeper: APIClient, flour: Ingredient
) -> None:
    receive(keeper, flour)
    original = StockMovement.objects.get()

    first = reverse(keeper, original)
    second = reverse(keeper, original)
    again = reverse(keeper, StockMovement.objects.latest("pk"))

    assert first.status_code == 201
    assert first.json()["data"]["delta_base"] == "-2000.000"
    assert first.json()["data"]["reverses"] == original.pk
    assert (second.status_code, again.status_code) == (409, 409)
    assert second.json()["error"]["code"] == "conflict"
    assert StockMovement.objects.count() == 2
    assert on_hand(keeper, flour) == "0.000"


def test_a_reversal_may_not_take_a_lot_below_zero(keeper: APIClient, flour: Ingredient) -> None:
    receive(keeper, flour)
    original = StockMovement.objects.get()
    StockMovement.objects.create(
        ingredient=flour,
        lot=original.lot,
        delta_base=Decimal(-500),
        movement_type=StockMovement.Type.WASTE,
        occurred_at=timezone.now(),
    )

    response = reverse(keeper, original)

    assert response.status_code == 409
    assert StockMovement.objects.count() == 2


def test_a_reversal_needs_a_reason(keeper: APIClient, flour: Ingredient) -> None:
    receive(keeper, flour)

    response = reverse(keeper, StockMovement.objects.get(), note="  ")

    assert response.status_code == 400
    assert "note" in response.json()["error"]["details"]


def test_the_alerts_list_only_lots_with_something_left(
    keeper: APIClient, flour: Ingredient
) -> None:
    receive(keeper, flour, expires_on=str(day(2)))
    gone = receive(keeper, flour, expires_on=str(day(3)))
    reverse(keeper, StockMovement.objects.get(lot_id=gone))

    data = keeper.get(LOTS, {"expiring": "true"}).json()["data"]

    assert [lot["days_left"] for lot in data] == [2]


@pytest.mark.parametrize("field", ["active", "is_tracked"])
def test_a_retired_or_untracked_ingredient_takes_no_lots(
    field: str, keeper: APIClient, flour: Ingredient
) -> None:
    Ingredient.objects.filter(pk=flour.pk).update(**{field: False})

    response = keeper.post(
        LOTS,
        {"ingredient": flour.pk, "qty": "1", "unit": "kg", "expires_on": str(day(3))},
        format="json",
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )

    assert response.status_code == 400
    assert "ingredient" in response.json()["error"]["details"]


def test_a_retired_package_takes_no_lots(
    keeper: APIClient, flour: Ingredient, flour_sack: Any
) -> None:
    flour_sack.active = False
    flour_sack.save()

    response = keeper.post(
        LOTS,
        {
            "ingredient": flour.pk,
            "package": flour_sack.pk,
            "package_count": 1,
            "expires_on": str(day(3)),
        },
        format="json",
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )

    assert response.status_code == 400
    assert "package" in response.json()["error"]["details"]


def test_a_lot_cannot_be_deleted(keeper: APIClient, flour: Ingredient) -> None:
    lot = receive(keeper, flour)

    assert keeper.delete(f"{LOTS}{lot}/").status_code in (403, 405)
    assert StockLot.objects.filter(pk=lot).exists()


def test_cost_is_hidden_without_view_cost(
    keeper: APIClient,
    flour: Ingredient,
    make_user: Callable[..., User],
    grant: Callable[[User, str], User],
) -> None:
    receive(keeper, flour)
    cook = grant(make_user("cook@example.com"), "inventory.view_stock")
    keeper.force_authenticate(cook)

    movement = keeper.get(MOVEMENTS).json()["data"][0]
    lot = keeper.get(LOTS).json()["data"][0]

    assert movement["unit_cost_base"] is None
    assert lot["unit_cost_base"] is None


@pytest.mark.parametrize("url", [STOCK, MOVEMENTS])
def test_stock_is_closed_to_someone_without_permission(
    url: str, api: APIClient, user: User
) -> None:
    api.force_authenticate(user)

    assert api.get(url).status_code == 403


def test_reversing_needs_adjust_stock(
    keeper: APIClient,
    flour: Ingredient,
    make_user: Callable[..., User],
    grant: Callable[[User, str], User],
) -> None:
    receive(keeper, flour)
    buyer = grant(make_user("buyer@example.com"), "inventory.register_purchase")
    keeper.force_authenticate(buyer)

    assert reverse(keeper, StockMovement.objects.get()).status_code == 403


def test_the_backfill_gives_each_lot_in_stock_one_opening_movement(flour: Ingredient) -> None:
    lots = [
        StockLot.objects.create(
            ingredient=flour, qty_base=Decimal(qty), received_on=day(-3), expires_on=day(9)
        )
        for qty in (100, 200)
    ]

    # `active` is gone from the model by now, so a stub stands in for the old column:
    # only the first lot was still in stock.
    class OldLots:
        def filter(self, **_: Any) -> Any:
            return StockLot.objects.filter(pk=lots[0].pk)

    class Registry:
        def get_model(self, app: str, name: str) -> Any:
            if name == "StockLot":
                return type("Lot", (), {"objects": OldLots()})
            return apps.get_model(app, name)

    backfill.create_opening_movements(Registry(), None)
    backfill.create_opening_movements(Registry(), None)

    movement = StockMovement.objects.get()
    assert (movement.lot_id, movement.delta_base) == (lots[0].pk, Decimal("100"))
    assert movement.business_date == day(-3)
    assert movement.actor is None


def test_a_lot_of_an_uncosted_ingredient_has_no_cost(
    keeper: APIClient, pepperoni: Ingredient
) -> None:
    keeper.post(
        LOTS,
        {"ingredient": pepperoni.pk, "qty": "10", "unit": "each", "expires_on": str(day(3))},
        format="json",
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )

    movement = StockMovement.objects.get()
    assert movement.unit_cost_base is None
    assert str(movement).startswith("Pepperoni")
    assert len(keeper.get(LOTS, {"expiring": "false"}).json()["data"]) == 1
