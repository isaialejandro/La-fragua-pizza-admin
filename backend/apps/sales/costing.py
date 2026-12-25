"""What a product costs and what it sells for (docs/specs/product-costing.md §4).

Pure ``Decimal`` arithmetic, no database. Components keep four decimals, so a few
centavos of water per pizza do not vanish; money is rounded to cents once, on the
price and on the IVA split.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal
from typing import Final

__all__ = [
    "MAX_PRICE",
    "Breakdown",
    "Line",
    "Profile",
    "Totals",
    "breakdown",
    "net_of_tax",
    "order_totals",
    "selling_price",
]

_CENT: Final = Decimal("0.01")
_UNIT: Final = Decimal("0.0001")
_HUNDRED: Final = Decimal(100)
#: The daily minimum wage is paid for seven days, the rest day included.
_PAID_DAYS: Final = 7
MAX_PRICE: Final = Decimal("999999.99")


@dataclass(frozen=True, slots=True)
class Line:
    """One amount in pesos, already resolved from an ingredient if it had one."""

    description: str
    amount: Decimal
    is_base: bool
    per_batch: bool


@dataclass(frozen=True, slots=True)
class Profile:
    batch_yield: int
    labor_minutes: int
    kwh: Decimal
    water_litres: Decimal
    markup_percent: Decimal | None
    lines: Sequence[Line]


@dataclass(frozen=True, slots=True)
class Breakdown:
    """Per sellable unit."""

    base: Decimal
    labor: Decimal
    electricity: Decimal
    water: Decimal
    expenses: Sequence[tuple[str, Decimal]]
    additional: Decimal
    cost: Decimal
    margin: Decimal
    net: Decimal
    iva: Decimal
    price: Decimal
    iva_percent: Decimal

    def as_json(self) -> dict[str, object]:
        """Strings, never floats: this is also what an order freezes."""
        names = ("base", "labor", "electricity", "water", "additional", "cost", "margin")
        return {
            **{name: f"{getattr(self, name):.4f}" for name in names},
            **{name: f"{getattr(self, name):.2f}" for name in ("net", "iva", "price")},
            "iva_percent": f"{self.iva_percent:.2f}",
            "expenses": [
                {"description": description, "amount": f"{amount:.4f}"}
                for description, amount in self.expenses
            ],
        }


@dataclass(frozen=True, slots=True)
class Totals:
    subtotal: Decimal
    discount: Decimal
    tax: Decimal
    tip: Decimal
    total: Decimal


def _unit(value: Decimal) -> Decimal:
    return value.quantize(_UNIT, ROUND_HALF_UP)


def _cents(value: Decimal) -> Decimal:
    return value.quantize(_CENT, ROUND_HALF_UP)


def net_of_tax(gross: Decimal, iva_percent: Decimal) -> Decimal:
    """The part of an IVA-included amount that is not IVA."""
    return _cents(gross * _HUNDRED / (_HUNDRED + iva_percent))


def _components(
    profile: Profile, params: Mapping[str, Decimal]
) -> tuple[Decimal, Decimal, Decimal, Decimal, list[tuple[str, Decimal]]]:
    batch = Decimal(profile.batch_yield)
    hourly = (
        params["daily_wage"]
        * _PAID_DAYS
        / params["weekly_hours"]
        * params["integration_factor"]
        * (_HUNDRED + params["burden_percent"])
        / _HUNDRED
    )

    def per_unit(line: Line) -> Decimal:
        return _unit(line.amount / batch if line.per_batch else line.amount)

    base = sum((per_unit(line) for line in profile.lines if line.is_base), Decimal(0))
    expenses = [(line.description, per_unit(line)) for line in profile.lines if not line.is_base]
    labor = _unit(profile.labor_minutes * hourly / 60 / batch)
    electricity = _unit(profile.kwh * params["kwh_price"] / batch)
    water = _unit(profile.water_litres * params["water_price_m3"] / 1000 / batch)
    return base, labor, electricity, water, expenses


def selling_price(profile: Profile, params: Mapping[str, Decimal]) -> Decimal:
    """Cost plus markup plus IVA, rounded up to the rounding step."""
    base, labor, electricity, water, expenses = _components(profile, params)
    cost = base + labor + electricity + water + sum((a for _, a in expenses), Decimal(0))
    markup = params["markup_percent"] if profile.markup_percent is None else profile.markup_percent
    target = cost * (_HUNDRED + markup) * (_HUNDRED + params["iva_percent"]) / 10_000
    step = params["rounding_step"]
    # Quantised first, so a stray 0.0000001 never costs the customer a whole step.
    return _cents((_unit(target) / step).to_integral_value(ROUND_CEILING) * step)


def breakdown(
    profile: Profile,
    params: Mapping[str, Decimal],
    price: Decimal,
    options: Sequence[tuple[str, Decimal]] = (),
) -> Breakdown:
    """The figures behind one unit sold at ``price``, IVA included."""
    base, labor, electricity, water, expenses = _components(profile, params)
    expenses = [*expenses, *options]
    additional = labor + electricity + water + sum((a for _, a in expenses), Decimal(0))
    net = net_of_tax(price, params["iva_percent"])
    cost = base + additional
    return Breakdown(
        base=base,
        labor=labor,
        electricity=electricity,
        water=water,
        expenses=expenses,
        additional=additional,
        cost=cost,
        margin=net - cost,
        net=net,
        iva=price - net,
        price=price,
        iva_percent=params["iva_percent"],
    )


def order_totals(
    subtotal: Decimal, iva_percent: Decimal, discount_percent: int, tip_percent: int
) -> Totals:
    """Prices include IVA, so it is split once from what is paid; the tip carries none."""
    discount = _cents(subtotal * discount_percent / _HUNDRED)
    paid = subtotal - discount
    net = net_of_tax(paid, iva_percent)
    tip = _cents(net * tip_percent / _HUNDRED)
    return Totals(subtotal=subtotal, discount=discount, tax=paid - net, tip=tip, total=paid + tip)
