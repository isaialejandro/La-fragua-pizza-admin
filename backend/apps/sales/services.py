"""Rules that need the database: values in force, prices, and registering an order."""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db import connection, transaction
from django.db.models import Exists, F, Max, OuterRef, Prefetch, QuerySet, Subquery
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.accounts.models import User
from apps.core.api.exceptions import Conflict
from apps.core.business_date import business_date_for, current_business_date
from apps.sales import costing
from apps.sales.models import (
    CostLine,
    Device,
    MenuOption,
    Order,
    OrderLine,
    OrderLineCost,
    OrderVoid,
    ParameterValue,
    PricePublication,
    SaleProduct,
)

Key = ParameterValue.Key
Source = ParameterValue.Source

#: Held while a new device takes its number, so two cannot take the same one.
_DEVICE_LOCK = 0x4C46_0001


@dataclass(frozen=True, slots=True)
class Parameter:
    key: str
    default: Decimal | None
    custom: Decimal | None
    note: str

    @property
    def value(self) -> Decimal | None:
        return self.default if self.custom is None else self.custom

    @property
    def source(self) -> str | None:
        if self.custom is not None:
            return Source.CUSTOM
        return None if self.default is None else Source.DEFAULT


def parameters(day: dt.date | None = None) -> list[Parameter]:
    """Every parameter as it stands on ``day``, in the order they are declared."""
    rows = (
        ParameterValue.objects.filter(effective_from__lte=day or current_business_date())
        .order_by("key", "source", "-effective_from", "-pk")
        .distinct("key", "source")
    )
    latest = {(row.key, row.source): row for row in rows}

    def one(key: str) -> Parameter:
        default = latest.get((key, Source.DEFAULT))
        custom = latest.get((key, Source.CUSTOM))
        return Parameter(
            key=key,
            default=default.value if default else None,
            custom=custom.value if custom else None,
            note=default.note if default else "",
        )

    return [one(key) for key in Key.values]


def in_force(day: dt.date | None = None) -> dict[str, Decimal] | None:
    """The values to calculate with, or None while the owner still owes one."""
    values = {row.key: row.value for row in parameters(day)}
    complete = {key: value for key, value in values.items() if value is not None}
    return complete if len(complete) == len(values) else None


def _iva(day: dt.date | None = None) -> Decimal:
    value = next(row.value for row in parameters(day) if row.key == Key.IVA_PERCENT)
    # The migration seeds a default and a default cannot be blank.
    assert value is not None  # noqa: S101  # nosec B101
    return value


def current_iva() -> Decimal:
    return _iva()


def with_price() -> QuerySet[SaleProduct]:
    """Products with their published price (null: never published) and their costs."""
    latest = PricePublication.objects.filter(product=OuterRef("pk")).order_by("-pk")
    return SaleProduct.objects.annotate(
        price=Subquery(latest.values("price")[:1])
    ).prefetch_related(
        Prefetch("cost_lines", CostLine.objects.select_related("ingredient", "expense_type"))
    )


def on_menu() -> QuerySet[SaleProduct]:
    """Active products somebody has published a price for."""
    return with_price().filter(active=True, price__isnull=False)  # type: ignore[misc]


def line_amount(line: Any) -> Decimal:
    """Pesos of a cost line, typed or taken from the ingredient's current cost."""
    if line.ingredient is None:
        return Decimal(line.amount)
    return Decimal(line.qty_base * line.ingredient.current_unit_cost)


def profile_of(product: SaleProduct, lines: Iterable[CostLine]) -> costing.Profile:
    return costing.Profile(
        batch_yield=product.batch_yield,
        labor_minutes=product.labor_minutes,
        kwh=Decimal(product.kwh),
        water_litres=Decimal(product.water_litres),
        markup_percent=product.markup_percent,
        lines=[
            costing.Line(
                description=line.label,
                amount=line_amount(line),
                is_base=line.kind == CostLine.Kind.BASE,
                per_batch=line.basis == CostLine.Basis.BATCH,
            )
            for line in lines
        ],
    )


def computed(profile: costing.Profile, params: Mapping[str, Decimal]) -> dict[str, object]:
    """The breakdown at the price the profile works out to today."""
    price = costing.selling_price(profile, params)
    return costing.breakdown(profile, params, price).as_json()


@transaction.atomic
def save_product(
    product: SaleProduct, fields: Mapping[str, Any], lines: Sequence[CostLine] | None
) -> SaleProduct:
    """Saving never moves the selling price; only :func:`publish` does."""
    for name, value in fields.items():
        setattr(product, name, value)
    product.save()
    if lines is not None:
        product.cost_lines.all().delete()
        for line in lines:
            line.product = product
        CostLine.objects.bulk_create(lines)
    return with_price().get(pk=product.pk)


@transaction.atomic
def publish(product_id: int, expected: Decimal, actor: User) -> PricePublication:
    """Make the computed price the menu price, if it is still the one the person saw."""
    # `of`: the annotated price cannot be locked, and need not be.
    SaleProduct.objects.select_for_update().get(pk=product_id)
    product = with_price().get(pk=product_id)
    params = in_force()
    if params is None:
        raise Conflict(_("Fill in the missing calculation parameters first."))
    profile = profile_of(product, product.cost_lines.all())
    price = costing.selling_price(profile, params)
    if price != expected:
        raise Conflict(_("The computed price has changed. Review it and publish again."))
    if not 0 < price <= costing.MAX_PRICE:
        raise Conflict(_("This price is out of range. Review the product's costs."))
    return PricePublication.objects.create(
        product=product,
        price=price,
        breakdown=costing.breakdown(profile, params, price).as_json(),
        actor=actor,
    )


@dataclass(frozen=True, slots=True)
class NewLine:
    id: UUID
    product: SaleProduct
    options: Sequence[MenuOption]
    quantity: int
    note: str


def _frozen_cost(
    line: OrderLine, new: NewLine, params: Mapping[str, Decimal] | None
) -> OrderLineCost | None:
    if params is None:
        return None
    profile = profile_of(new.product, new.product.cost_lines.all())
    options = [(option.name, option.cost) for option in new.options]
    figures = costing.breakdown(profile, params, line.unit_price, options)
    return OrderLineCost(
        line=line,
        breakdown=figures.as_json(),
        parameters={key: str(value) for key, value in params.items()},
    )


def _next_folio(device_id: UUID) -> str:
    """T2-00042: the device's number and its own count. Needs a transaction.

    The count lives on the device's row, so a refused order gives its folio back.
    """
    devices = Device.objects.filter(pk=device_id)
    if not devices.exists():
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [_DEVICE_LOCK])
        last = Device.objects.aggregate(last=Max("number"))["last"] or 0
        Device.objects.get_or_create(pk=device_id, defaults={"number": last + 1})
    devices.update(last_folio=F("last_folio") + 1)
    device = devices.get()
    return f"{device}-{device.last_folio:05d}"


def orders() -> QuerySet[Order]:
    """Registered orders, each saying whether it was voided."""
    voids = OrderVoid.objects.filter(order=OuterRef("pk"))
    return (
        Order.objects.annotate(voided=Exists(voids))
        .select_related("void__actor")
        .prefetch_related("lines")
    )


@transaction.atomic
def void_order(order: Order, *, reason: str, actor: User) -> Order:
    """Mark the order as not counting. Its lines, totals and costs stay as sold."""
    if OrderVoid.objects.filter(order=order).exists():
        raise Conflict(_("This order is already void."))
    now = timezone.now()
    OrderVoid.objects.create(
        order=order,
        reason=reason,
        actor=actor,
        occurred_at=now,
        business_date=business_date_for(now),
        correlation_id=order.correlation_id,
    )
    return orders().get(pk=order.pk)


@transaction.atomic
def register_order(
    header: Mapping[str, Any], lines: Sequence[NewLine], expected_total: Decimal, actor: User
) -> Order:
    """Price the order from what is published now, and freeze every figure."""
    now = timezone.now()
    iva = _iva()

    def unit_price(new: NewLine) -> Decimal:
        # The serializer refuses a product without a published price.
        published: Decimal = new.product.price  # type: ignore[attr-defined]
        return published + sum((option.price for option in new.options), Decimal(0))

    subtotal = sum((unit_price(new) * new.quantity for new in lines), Decimal(0))
    totals = costing.order_totals(subtotal, iva, header["discount_percent"], header["tip_percent"])
    if totals.total != expected_total:
        raise Conflict(_("Prices changed while you were taking the order. Review the total."))

    order = Order.objects.create(
        **header,
        folio=_next_folio(header["device_id"]),
        iva_percent=iva,
        subtotal=totals.subtotal,
        discount=totals.discount,
        tax=totals.tax,
        tip=totals.tip,
        total=totals.total,
        actor=actor,
        occurred_at=now,
        business_date=business_date_for(now),
    )
    rows = OrderLine.objects.bulk_create(
        OrderLine(
            id=new.id,
            order=order,
            position=position,
            product=new.product,
            name=new.product.name,
            options=[{"name": o.name, "price": f"{o.price:.2f}"} for o in new.options],
            note=new.note,
            unit_price=unit_price(new),
            quantity=new.quantity,
        )
        for position, new in enumerate(lines)
    )
    params = in_force()
    costs = [_frozen_cost(row, new, params) for row, new in zip(rows, lines, strict=True)]
    OrderLineCost.objects.bulk_create(cost for cost in costs if cost is not None)
    return order
