"""Receipts, waste, counts and idempotency: everything that posts to the ledger."""

from __future__ import annotations

import datetime as dt
import threading
import uuid
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Ingredient, PurchasePackage
from apps.core.business_date import business_date_for
from apps.core.models import IdempotencyKey
from apps.inventory import services
from apps.inventory.models import Receipt, StockCount, StockLot, StockMovement, WasteLog

pytestmark = [pytest.mark.django_db, pytest.mark.integration]

API = "/api/v1/"
LOTS = f"{API}stock-lots/"
RECEIPTS = f"{API}receipts/"
WASTE = f"{API}waste/"
COUNTS = f"{API}stock-counts/"
CODES = (
    "view_stock",
    "view_cost",
    "register_purchase",
    "adjust_stock",
    "register_waste",
    "perform_count",
    "approve_count",
)


def day(offset: int) -> str:
    return str(business_date_for(timezone.now()) + dt.timedelta(days=offset))


@pytest.fixture
def boss(user: User, grant: Callable[[User, str], User], api: APIClient) -> APIClient:
    for code in CODES:
        user = grant(user, f"inventory.{code}")
    api.force_authenticate(user)
    return api


def post(api: APIClient, url: str, body: dict[str, Any] | None = None, key: str = "") -> Any:
    return api.post(url, body or {}, format="json", HTTP_IDEMPOTENCY_KEY=key or str(uuid.uuid4()))


def stock(flour: Ingredient) -> Decimal:
    return services.balance(ingredient=flour)


def bill(flour: Ingredient, sack: PurchasePackage, **extra: Any) -> dict[str, Any]:
    line = {
        "ingredient": flour.pk,
        "package": sack.pk,
        "package_count": 2,
        "line_total": "1500.00",
        "expires_on": day(60),
    }
    header = {"supplier_name": "Costco", "folio": "A-1", "tax_total": "0", "total": "1500.00"}
    return header | {"lines": [line]} | extra


def lot_of(api: APIClient, flour: Ingredient, kg: str, expires: int) -> int:
    body = {"ingredient": flour.pk, "qty": kg, "unit": "kg", "expires_on": day(expires)}
    response = post(api, LOTS, body)
    assert response.status_code == 201, response.json()
    return int(response.json()["data"]["id"])


def waste(api: APIClient, flour: Ingredient, kg: str, **extra: Any) -> Any:
    body = {"ingredient": flour.pk, "qty": kg, "unit": "kg", "reason": "spoilage"}
    return post(api, WASTE, body | extra)


# ── receipts ──────────────────────────────────────────────────────────────


def test_a_receipt_of_two_packages_stocks_base_units_and_updates_costs(
    boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    response = post(boss, RECEIPTS, bill(flour, flour_sack))

    assert response.status_code == 201, response.json()
    data = response.json()["data"]
    assert data["lines"][0]["qty_base"] == "50000.000"
    assert data["total"] == "1500.00"
    movement = StockMovement.objects.get()
    assert (movement.delta_base, movement.unit_cost_base) == (Decimal(50000), Decimal("0.03"))
    assert movement.receipt_line is not None
    assert StockLot.objects.get().expires_on.isoformat() == day(60)
    assert stock(flour) == Decimal(50000)
    flour.refresh_from_db()
    flour_sack.refresh_from_db()
    assert (flour.current_unit_cost, flour_sack.last_price) == (Decimal("0.03"), Decimal(750))


def test_an_untracked_line_is_recorded_without_stock(
    boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    water = Ingredient.objects.create(name="Agua", base_unit="ml", is_tracked=False)
    body = bill(flour, flour_sack, total="1520.00")
    body["lines"].append({"ingredient": water.pk, "qty": "20", "unit": "l", "line_total": "20.00"})

    response = post(boss, RECEIPTS, body)

    assert response.status_code == 201, response.json()
    assert response.json()["data"]["lines"][1]["lot"] is None
    assert StockMovement.objects.count() == 1


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"total": "1400.00"}, "total"),
        ({"lines": []}, "lines"),
        ({"occurred_at": "2099-01-01T00:00:00Z"}, "occurred_at"),
        ({"supplier_name": " "}, "supplier_name"),
    ],
)
def test_a_bill_that_does_not_add_up_is_refused(
    change: dict[str, Any],
    field: str,
    boss: APIClient,
    flour: Ingredient,
    flour_sack: PurchasePackage,
) -> None:
    response = post(boss, RECEIPTS, bill(flour, flour_sack) | change)

    assert response.status_code == 400
    assert field in response.json()["error"]["details"]
    assert not Receipt.objects.exists()


@pytest.mark.parametrize("missing", ["expires_on", "line_total"])
def test_a_tracked_line_needs_its_expiry_and_price(
    missing: str, boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    body = bill(flour, flour_sack)
    del body["lines"][0][missing]

    assert post(boss, RECEIPTS, body).status_code == 400


def test_a_price_too_large_to_cost_is_refused(boss: APIClient, flour: Ingredient) -> None:
    line = {"ingredient": flour.pk, "qty": "0.001", "unit": "g", "expires_on": day(3)}
    body = {
        "supplier_name": "x",
        "total": "9999999999.00",
        "lines": [line | {"line_total": "9999999999.00"}],
    }

    assert post(boss, RECEIPTS, body).status_code == 400


def test_the_same_folio_from_a_supplier_is_entered_once_until_voided(
    boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    first = post(boss, RECEIPTS, bill(flour, flour_sack)).json()["data"]["id"]
    twin = post(boss, RECEIPTS, bill(flour, flour_sack, supplier_name="COSTCO"))
    voided = post(boss, f"{RECEIPTS}{first}/void/", {"note": "typed twice"})
    again = post(boss, f"{RECEIPTS}{first}/void/", {"note": "typed twice"})
    retyped = post(boss, RECEIPTS, bill(flour, flour_sack))

    assert twin.status_code == 400
    assert "folio" in twin.json()["error"]["details"]
    assert (voided.status_code, again.status_code, retyped.status_code) == (200, 409, 201)
    assert voided.json()["data"]["voided_at"]
    assert stock(flour) == Decimal(50000)


def test_a_receipt_that_has_been_used_cannot_be_voided(
    boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    receipt = post(boss, RECEIPTS, bill(flour, flour_sack)).json()["data"]["id"]
    waste(boss, flour, "1")

    response = post(boss, f"{RECEIPTS}{receipt}/void/", {"note": "wrong"})

    assert response.status_code == 409
    assert Receipt.objects.get().voided_at is None


def test_receipt_costs_are_hidden_without_view_cost(
    boss: APIClient,
    flour: Ingredient,
    flour_sack: PurchasePackage,
    make_user: Callable[..., User],
    grant: Callable[[User, str], User],
) -> None:
    post(boss, RECEIPTS, bill(flour, flour_sack))
    boss.force_authenticate(grant(make_user("cook@example.com"), "inventory.view_stock"))

    row = boss.get(RECEIPTS).json()["data"][0]

    assert (row["total"], row["tax_total"], row["lines"][0]["line_total"]) == (None, None, None)


# ── waste ─────────────────────────────────────────────────────────────────


def test_waste_takes_the_lot_that_expires_first(boss: APIClient, flour: Ingredient) -> None:
    late = lot_of(boss, flour, "2", 30)
    soon = lot_of(boss, flour, "1", 3)

    response = waste(boss, flour, "1.5")

    assert response.status_code == 201, response.json()
    taken = {m.lot_id: m.delta_base for m in StockMovement.objects.filter(movement_type="waste")}
    assert taken == {soon: Decimal(-1000), late: Decimal(-500)}
    assert stock(flour) == Decimal(1500)
    assert WasteLog.objects.get().qty_base == Decimal(1500)


def test_waste_from_a_chosen_lot_stops_at_what_it_holds(boss: APIClient, flour: Ingredient) -> None:
    lot = lot_of(boss, flour, "1", 3)
    lot_of(boss, flour, "5", 30)

    too_much = waste(boss, flour, "2", lot=lot)
    fits = waste(boss, flour, "1", lot=lot)

    assert too_much.status_code == 400
    assert "qty" in too_much.json()["error"]["details"]
    assert fits.status_code == 201


def test_waste_larger_than_the_stock_is_refused(boss: APIClient, flour: Ingredient) -> None:
    lot_of(boss, flour, "1", 3)

    response = waste(boss, flour, "1.001")

    assert response.status_code == 400
    assert stock(flour) == Decimal(1000)
    assert not WasteLog.objects.exists()


def test_a_lot_of_another_ingredient_is_refused(
    boss: APIClient, flour: Ingredient, olive_oil: Ingredient
) -> None:
    lot = lot_of(boss, flour, "1", 3)
    body = {"ingredient": olive_oil.pk, "qty": "1", "unit": "l", "reason": "dropped", "lot": lot}

    response = post(boss, WASTE, body)

    assert "lot" in response.json()["error"]["details"]


# ── counts ────────────────────────────────────────────────────────────────


def draft(api: APIClient, flour: Ingredient, kg: str | None) -> int:
    line: dict[str, Any] = {"ingredient": flour.pk}
    if kg is not None:
        line |= {"qty": kg, "unit": "kg"}
    response = post(api, COUNTS, {"name": "Weekly", "lines": [line]})
    assert response.status_code == 201, response.json()
    return int(response.json()["data"]["id"])


def step(api: APIClient, count: int, name: str) -> Any:
    return post(api, f"{COUNTS}{count}/{name}/")


@pytest.mark.parametrize(("counted", "expected"), [("0.5", 500), ("3", 3000), ("0", 0)])
def test_approval_posts_the_difference_and_nothing_before_it(
    counted: str, expected: int, boss: APIClient, flour: Ingredient
) -> None:
    lot_of(boss, flour, "2", 30)
    count = draft(boss, flour, counted)

    step(boss, count, "submit")
    before = stock(flour)
    approved = step(boss, count, "approve")

    assert before == Decimal(2000)
    assert approved.status_code == 200, approved.json()
    assert approved.json()["data"]["state"] == "approved"
    assert stock(flour) == Decimal(expected)


def test_movements_after_submitting_are_kept(boss: APIClient, flour: Ingredient) -> None:
    lot_of(boss, flour, "2", 30)
    count = draft(boss, flour, "1.5")
    step(boss, count, "submit")
    waste(boss, flour, "1")

    step(boss, count, "approve")

    assert stock(flour) == Decimal(500)


def test_a_shortage_larger_than_what_is_left_asks_for_a_recount(
    boss: APIClient, flour: Ingredient
) -> None:
    lot_of(boss, flour, "2", 30)
    count = draft(boss, flour, "0")
    step(boss, count, "submit")
    waste(boss, flour, "1")

    response = step(boss, count, "approve")

    assert response.status_code == 409
    assert StockCount.objects.get().state == "submitted"
    assert stock(flour) == Decimal(1000)


def test_a_line_left_empty_is_not_a_zero(boss: APIClient, flour: Ingredient) -> None:
    lot_of(boss, flour, "2", 30)
    count = draft(boss, flour, None)

    response = step(boss, count, "submit")

    assert response.status_code == 409
    patched = boss.patch(
        f"{COUNTS}{count}/",
        {"lines": [{"ingredient": flour.pk, "qty": "1", "unit": "kg"}]},
        format="json",
    )
    assert patched.json()["data"]["lines"][0]["counted_qty_base"] == "1000.000"


def test_only_one_draft_and_each_step_happens_in_order(boss: APIClient, flour: Ingredient) -> None:
    count = draft(boss, flour, "1")
    second = post(boss, COUNTS, {"name": "Other", "lines": []})
    early = step(boss, count, "approve")
    step(boss, count, "submit")
    edit = boss.patch(f"{COUNTS}{count}/", {"name": "New"}, format="json")
    resubmit = step(boss, count, "submit")

    assert [r.status_code for r in (second, early, edit, resubmit)] == [409, 409, 409, 409]


def test_a_count_refuses_the_same_ingredient_twice_and_untracked_ones(
    boss: APIClient, flour: Ingredient
) -> None:
    water = Ingredient.objects.create(name="Agua", base_unit="ml", is_tracked=False)

    twice = post(boss, COUNTS, {"name": "x", "lines": [{"ingredient": flour.pk}] * 2})
    untracked = post(boss, COUNTS, {"name": "x", "lines": [{"ingredient": water.pk}]})

    assert (twice.status_code, untracked.status_code) == (400, 400)


def test_submit_is_not_approve(
    boss: APIClient,
    flour: Ingredient,
    make_user: Callable[..., User],
    grant: Callable[[User, str], User],
) -> None:
    count = draft(boss, flour, "1")
    step(boss, count, "submit")
    cook = grant(make_user("cook@example.com"), "inventory.perform_count")
    boss.force_authenticate(cook)

    assert step(boss, count, "approve").status_code == 403
    assert boss.delete(f"{COUNTS}{count}/").status_code == 403


def test_an_unapproved_count_can_be_thrown_away_and_an_approved_one_cannot(
    boss: APIClient, flour: Ingredient
) -> None:
    first = draft(boss, flour, "1")
    assert boss.delete(f"{COUNTS}{first}/").status_code == 204
    second = draft(boss, flour, "1")
    step(boss, second, "submit")
    step(boss, second, "approve")

    assert boss.delete(f"{COUNTS}{second}/").status_code == 409


# ── idempotency and concurrency ───────────────────────────────────────────


def test_a_replayed_key_returns_the_first_answer_and_posts_once(
    boss: APIClient, flour: Ingredient
) -> None:
    lot_of(boss, flour, "2", 30)
    body = {"ingredient": flour.pk, "qty": "1", "unit": "kg", "reason": "dropped"}

    first = post(boss, WASTE, body, key="abc")
    replay = post(boss, WASTE, body, key="abc")
    other = post(boss, WASTE, body | {"qty": "0.5"}, key="abc")

    assert (first.status_code, replay.status_code, other.status_code) == (201, 201, 409)
    assert first.json()["data"] == replay.json()["data"]
    assert other.json()["error"]["code"] == "idempotency_key_reused"
    assert stock(flour) == Decimal(1000)


def test_a_failed_request_does_not_burn_its_key(boss: APIClient, flour: Ingredient) -> None:
    body = {"ingredient": flour.pk, "qty": "1", "unit": "kg", "reason": "dropped"}

    refused = post(boss, WASTE, body, key="abc")
    lot_of(boss, flour, "2", 30)
    accepted = post(boss, WASTE, body, key="abc")

    assert (refused.status_code, accepted.status_code) == (400, 201)


@pytest.mark.parametrize("url", [RECEIPTS, WASTE, LOTS])
def test_a_posting_without_a_key_is_refused(
    url: str, boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    response = boss.post(url, bill(flour, flour_sack), format="json")

    assert response.status_code == 400
    assert "idempotency_key" in response.json()["error"]["details"]
    assert not IdempotencyKey.objects.exists()


@pytest.mark.parametrize("url", [RECEIPTS, WASTE, COUNTS])
def test_postings_are_closed_without_permission(url: str, api: APIClient, user: User) -> None:
    api.force_authenticate(user)

    assert api.post(url, {}, format="json").status_code == 403


def _race(actions: list[Callable[[], Any]]) -> list[Any]:
    gate = threading.Barrier(len(actions))
    results: list[Any] = []

    def run(action: Callable[[], Any]) -> None:
        try:
            gate.wait()
            results.append(action())
        finally:
            connection.close()

    threads = [threading.Thread(target=run, args=(a,)) for a in actions]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("same_key", [True, False])
def test_two_requests_at_once_cannot_spend_the_same_stock(same_key: bool) -> None:
    flour = Ingredient.objects.create(name="Harina", base_unit="g")
    cook = User.objects.create_superuser(username="c", email="c@example.com", password="x-1234-y")

    def request(key: str) -> int:
        api = APIClient()
        api.force_authenticate(cook)
        body = {"ingredient": flour.pk, "qty": "1", "unit": "kg", "reason": "dropped"}
        return int(post(api, WASTE, body, key=key).status_code)

    setup = APIClient()
    setup.force_authenticate(cook)
    lot_of(setup, flour, "1", 3)
    keys = ["k", "k"] if same_key else ["a", "b"]

    codes = _race([lambda k=k: request(k) for k in keys])  # type: ignore[misc]

    assert sorted(codes) == ([201, 201] if same_key else [201, 400])
    assert stock(flour) == 0
    assert WasteLog.objects.count() == 1


def test_a_unit_that_was_counted_is_locked(boss: APIClient, flour: Ingredient) -> None:
    assert not flour.has_quantities_in_base_unit()

    draft(boss, flour, "1")

    assert flour.has_quantities_in_base_unit()


# ── found in review ───────────────────────────────────────────────────────


def approved(api: APIClient, flour: Ingredient, kg: str) -> None:
    count = draft(api, flour, kg)
    step(api, count, "submit")
    assert step(api, count, "approve").status_code == 200


def test_a_spent_surplus_cannot_be_reversed_out_of_newer_lots(
    boss: APIClient, flour: Ingredient
) -> None:
    approved(boss, flour, "5")
    surplus = StockMovement.objects.get()
    waste(boss, flour, "5")
    lot_of(boss, flour, "10", 30)

    response = post(boss, f"{API}stock-movements/{surplus.pk}/reverse/", {"note": "x"})

    assert response.status_code == 409
    assert stock(flour) == Decimal(10000)


def test_two_counts_of_the_same_shelf_adjust_it_once(boss: APIClient, flour: Ingredient) -> None:
    lot_of(boss, flour, "10", 30)
    first = draft(boss, flour, "7")
    step(boss, first, "submit")
    second = draft(boss, flour, "7")
    step(boss, second, "submit")

    step(boss, first, "approve")
    response = step(boss, second, "approve")

    assert response.status_code == 409
    assert stock(flour) == Decimal(7000)


def test_stock_used_between_counting_and_submitting_is_not_a_surplus(
    boss: APIClient, flour: Ingredient
) -> None:
    lot_of(boss, flour, "10", 30)
    count = draft(boss, flour, "10")
    hidden = boss.get(f"{COUNTS}{count}/").json()["data"]["lines"][0]["theoretical_qty_base"]
    waste(boss, flour, "2")
    boss.patch(
        f"{COUNTS}{count}/",
        {"lines": [{"ingredient": flour.pk, "qty": "10", "unit": "kg"}]},
        format="json",
    )
    step(boss, count, "submit")
    step(boss, count, "approve")

    assert hidden is None
    assert stock(flour) == Decimal(8000)


def test_voiding_a_mistyped_bill_puts_the_old_prices_back(
    boss: APIClient, flour: Ingredient, flour_sack: PurchasePackage
) -> None:
    post(boss, RECEIPTS, bill(flour, flour_sack))
    typo = bill(flour, flour_sack, folio="A-2", total="150000.00")
    typo["lines"][0]["line_total"] = "150000.00"
    wrong = post(boss, RECEIPTS, typo).json()["data"]["id"]

    post(boss, f"{RECEIPTS}{wrong}/void/", {"note": "typo"})

    flour.refresh_from_db()
    flour_sack.refresh_from_db()
    assert (flour.current_unit_cost, flour_sack.last_price) == (Decimal("0.03"), Decimal(750))
