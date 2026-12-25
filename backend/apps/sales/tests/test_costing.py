"""The arithmetic, against hand-worked figures (docs/specs/product-costing.md §4)."""

from __future__ import annotations

from dataclasses import replace
from decimal import Decimal

import pytest

from apps.sales.costing import Line, Profile, breakdown, order_totals, selling_price

D = Decimal
PARAMS = {
    "iva_percent": D(16),
    "daily_wage": D("406.70"),
    "weekly_hours": D(46),
    "integration_factor": D("1.0493"),
    "burden_percent": D(25),
    "kwh_price": D("3.50"),
    "water_price_m3": D(25),
    "markup_percent": D(150),
    "rounding_step": D(1),
}
MARGHERITA = Profile(
    batch_yield=10,
    labor_minutes=60,
    kwh=D(12),
    water_litres=D(8),
    markup_percent=None,
    lines=[
        Line("Masa y queso", D("42.70"), is_base=True, per_batch=False),
        Line("Gas", D(30), is_base=False, per_batch=True),
    ],
)


def test_reference_product_is_itemised_and_priced() -> None:
    price = selling_price(MARGHERITA, PARAMS)
    figures = breakdown(MARGHERITA, PARAMS, price)

    assert price == D("169.00")
    assert figures.base == D("42.7000")
    assert figures.labor == D("8.1175")
    assert figures.electricity == D("4.2000")
    assert figures.water == D("0.0200")
    assert figures.expenses == [("Gas", D("3.0000"))]
    assert figures.additional == D("15.3375")
    assert figures.cost == D("58.0375")
    assert (figures.net, figures.iva) == (D("145.69"), D("23.31"))
    assert figures.margin == D("87.6525")


def test_price_rounds_up_to_the_step() -> None:
    assert selling_price(MARGHERITA, {**PARAMS, "rounding_step": D(5)}) == D("170.00")


def test_an_exact_price_is_not_pushed_up_a_step() -> None:
    profile = Profile(1, 0, D(0), D(0), D(100), [Line("x", D(50), True, False)])

    assert selling_price(profile, PARAMS) == D("116.00")


def test_product_markup_replaces_the_general_one() -> None:
    assert selling_price(replace(MARGHERITA, markup_percent=D(0)), PARAMS) == D("68.00")


def test_adjusted_iva_changes_price_and_split() -> None:
    params = {**PARAMS, "iva_percent": D(8)}
    price = selling_price(MARGHERITA, params)
    figures = breakdown(MARGHERITA, params, price)

    assert price == D("157.00")
    assert figures.net + figures.iva == price
    assert figures.iva == D("11.63")


def test_an_option_adds_to_the_cost() -> None:
    figures = breakdown(MARGHERITA, PARAMS, D("194.00"), [("Queso extra", D("9.5"))])

    assert figures.cost == D("67.5375")


@pytest.mark.parametrize(
    ("discount", "tip", "expected"),
    [
        (0, 0, ("0.00", "49.38", "0.00", "358.00")),
        (10, 15, ("35.80", "44.44", "41.66", "363.86")),
    ],
)
def test_order_iva_is_split_once_and_the_tip_carries_none(
    discount: int, tip: int, expected: tuple[str, ...]
) -> None:
    totals = order_totals(D("358.00"), D(16), discount, tip)

    assert (totals.discount, totals.tax, totals.tip, totals.total) == tuple(map(D, expected))
