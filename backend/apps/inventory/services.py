"""The only code that writes to the ledger.

Every posting locks its ingredient row first, so two requests cannot both read
the same balance and both spend it.
"""

from __future__ import annotations

import datetime as dt
import uuid
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import (
    Case,
    CharField,
    Count,
    DecimalField,
    F,
    Q,
    QuerySet,
    Sum,
    Value,
    When,
)
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import User
from apps.catalog.models import Ingredient, PurchasePackage
from apps.core.api.exceptions import Conflict
from apps.core.business_date import business_date_for, current_business_date
from apps.inventory.models import (
    Receipt,
    ReceiptLine,
    StockCount,
    StockCountLine,
    StockLot,
    StockMovement,
    WasteLog,
)

_UNIT_COST_QUANTUM = Decimal("0.000001")


def total(path: str) -> Coalesce:
    """``Sum()`` of movement deltas at ``path``, zero where there are none."""
    field: DecimalField[Decimal, Decimal] = DecimalField(max_digits=18, decimal_places=3)
    return Coalesce(Sum(path), Value(Decimal(0)), output_field=field)


def lots_with_remaining() -> QuerySet[StockLot]:
    # Explicit order: Django drops Meta.ordering from aggregating queries.
    return StockLot.objects.annotate(remaining=total("movements__delta_base")).order_by(
        "expires_on", "received_on", "pk"
    )


def tracked_stock() -> QuerySet[Ingredient]:
    """Tracked ingredients with their balance; retired ones only while stock is left."""
    return (
        Ingredient.objects.filter(is_tracked=True)
        .select_related("brand")
        .annotate(on_hand=total("stock_movements__delta_base"))
        .exclude(active=False, on_hand=0)
        .order_by("name_es", "pk")
    )


def stock_status(on_hand: Decimal, *, minimum: Decimal, par: Decimal) -> str:
    if on_hand <= 0:
        return "out"
    if on_hand < minimum:
        return "low"
    return "below_par" if on_hand < par else "ok"


def with_status(stock: QuerySet[Ingredient]) -> QuerySet[Ingredient]:
    """:func:`stock_status` in SQL, so a long list can be filtered and counted."""
    return stock.annotate(
        status=Case(
            When(on_hand__lte=0, then=Value("out")),
            When(on_hand__lt=F("min_on_hand_base"), then=Value("low")),
            When(on_hand__lt=F("par_qty_base"), then=Value("below_par")),
            default=Value("ok"),
            output_field=CharField(),
        )
    )


def status_counts() -> dict[str, int]:
    counts: dict[str, int] = with_status(tracked_stock()).aggregate(
        **{
            status: Count("pk", filter=Q(status=status))
            for status in ("out", "low", "below_par", "ok")
        }
    )
    return counts


def balance(**scope: Any) -> Decimal:
    result = StockMovement.objects.filter(**scope).aggregate(value=total("delta_base"))
    value: Decimal = result["value"]
    return value


def _lock(*ingredients: Ingredient | int) -> dict[int, Ingredient]:
    """Lock the rows in primary key order, so two postings cannot deadlock."""
    ids = {item if isinstance(item, int) else item.pk for item in ingredients}
    rows = Ingredient.objects.select_for_update().filter(pk__in=ids).order_by("pk")
    return {row.pk: row for row in rows}


def _receiving_movement(lot: StockLot, actor: User, **fields: Any) -> None:
    StockMovement.objects.create(
        ingredient_id=lot.ingredient_id,
        lot=lot,
        delta_base=lot.qty_base,
        movement_type=StockMovement.Type.PURCHASE_RECEIVE,
        unit_cost_base=lot.unit_cost_base,
        actor=actor,
        **fields,
    )


def consume(
    ingredient: Ingredient,
    qty: Decimal,
    *,
    lot: StockLot | None = None,
    spare_expired_on: dt.date | None = None,
    received_by: dt.date | None = None,
    **fields: Any,
) -> None:
    """Take ``qty`` out: from the chosen lot, else the one that expires first.

    With ``spare_expired_on``, lots already expired on that day are taken last.
    With ``received_by``, lots that arrived after that day are left alone.
    """

    def take(source: StockLot | None, amount: Decimal) -> None:
        StockMovement.objects.create(
            ingredient=ingredient,
            lot=source,
            delta_base=-amount,
            unit_cost_base=source.unit_cost_base if source else _unit_cost(ingredient, None),
            **fields,
        )

    if lot is not None:
        take(lot, qty)
        return

    left = qty
    stocked = list(lots_with_remaining().filter(ingredient=ingredient, remaining__gt=0))  # type: ignore[misc]
    if received_by:
        stocked = [row for row in stocked if row.received_on <= received_by]
    if day := spare_expired_on:
        stocked.sort(key=lambda row: row.expires_on < day)  # stable
    for row in stocked:
        used = min(left, row.remaining)  # type: ignore[attr-defined]
        take(row, used)
        left -= used
        if not left:
            return
    # Stock that belongs to no lot, such as a count surplus.
    take(None, left)


def _unit_cost(ingredient: Ingredient, package: PurchasePackage | None) -> Decimal | None:
    cost = package.unit_cost_base if package else None
    if cost is None:
        cost = ingredient.current_unit_cost or None
    return None if cost is None else cost.quantize(_UNIT_COST_QUANTUM, ROUND_HALF_UP)


@transaction.atomic
def receive_lot(
    *,
    actor: User,
    ingredient: Ingredient,
    qty_base: Decimal,
    received_on: dt.date,
    expires_on: dt.date,
    package: PurchasePackage | None = None,
) -> StockLot:
    """A lot arrives: the lot and its receiving movement, together."""
    _lock(ingredient)
    lot = StockLot.objects.create(
        ingredient=ingredient,
        package=package,
        qty_base=qty_base,
        unit_cost_base=_unit_cost(ingredient, package),
        received_on=received_on,
        expires_on=expires_on,
    )
    _receiving_movement(lot, actor, occurred_at=timezone.now())
    lot.remaining = qty_base  # type: ignore[attr-defined]
    return lot


@transaction.atomic
def reverse(movement: StockMovement, *, actor: User, note: str) -> StockMovement:
    """Undo a movement that no document owns, such as a hand-entered lot."""
    # Reversing one row of a document would leave the document saying something else.
    if movement.receipt_line_id:
        raise Conflict(_("This came from a purchase. Void the purchase instead."))
    if movement.waste_log_id:
        raise Conflict(_("This came from a waste entry. Void the waste entry instead."))
    if movement.count_line_id:
        raise Conflict(_("This came from a stock count. Correct it with a new count."))
    return _reverse(movement, actor=actor, note=note)


def _reverse(movement: StockMovement, *, actor: User, note: str) -> StockMovement:
    """Append a movement's opposite, once."""
    _lock(movement.ingredient)
    if movement.reverses_id:
        raise Conflict(_("A reversal cannot be reversed."))
    if StockMovement.objects.filter(reverses=movement).exists():
        raise Conflict(_("This movement was already reversed."))

    delta = -movement.delta_base
    # Stock in no lot is its own pool: what sits in lots cannot cover for it.
    scope: dict[str, Any] = (
        {"lot": movement.lot}
        if movement.lot
        else {"ingredient": movement.ingredient, "lot__isnull": True}
    )
    if delta < 0 and balance(**scope) + delta < 0:
        raise Conflict(_("Some of this stock has been used, so it cannot be reversed."))

    return StockMovement.objects.create(
        ingredient=movement.ingredient,
        lot=movement.lot,
        delta_base=delta,
        movement_type=StockMovement.Type.CORRECTION,
        unit_cost_base=movement.unit_cost_base,
        occurred_at=timezone.now(),
        actor=actor,
        note=note,
        reverses=movement,
    )


# ── receipts ──────────────────────────────────────────────────────────────


def _line_cost(line: ReceiptLine) -> Decimal:
    return (line.line_total / line.qty_base).quantize(_UNIT_COST_QUANTUM, ROUND_HALF_UP)


def _package_price(line: ReceiptLine) -> Decimal | None:
    if not (line.package_id and line.package_count):
        return None
    return (line.line_total / line.package_count).quantize(Decimal("0.0001"), ROUND_HALF_UP)


def _remember_price(line: ReceiptLine) -> None:
    """The last price paid becomes the current cost. A free line says nothing."""
    if not line.line_total:
        return
    # shortcut: last entered wins, even for a backdated bill; compare dates if that matters.
    ingredient = Ingredient.objects.filter(pk=line.ingredient_id)
    line.replaced_unit_cost = ingredient.values_list("current_unit_cost", flat=True).get()
    ingredient.update(current_unit_cost=_line_cost(line), updated_at=timezone.now())
    price = _package_price(line)
    if price is not None:
        package = PurchasePackage.objects.filter(pk=line.package_id)  # type: ignore[misc]
        line.replaced_package_price = package.values_list("last_price", flat=True).get()
        package.update(last_price=price, updated_at=timezone.now())
    line.save(update_fields=["replaced_unit_cost", "replaced_package_price"])


def _forget_price(line: ReceiptLine) -> None:
    """Take back a voided line's price, unless a newer one has already replaced it."""
    if not line.line_total:
        return
    # shortcut: void an older bill and then a newer one and the older price returns.
    Ingredient.objects.filter(pk=line.ingredient_id, current_unit_cost=_line_cost(line)).update(
        current_unit_cost=line.replaced_unit_cost, updated_at=timezone.now()
    )
    price = _package_price(line)
    if price is not None:
        PurchasePackage.objects.filter(pk=line.package_id, last_price=price).update(  # type: ignore[misc]
            last_price=line.replaced_package_price, updated_at=timezone.now()
        )


@transaction.atomic
def post_receipt(
    *, actor: User, lines: list[dict[str, Any]], occurred_at: dt.datetime, **header: Any
) -> Receipt:
    """A whole bill at once: every line, lot and movement, or none of them."""
    ingredients = _lock(*(line["ingredient"] for line in lines))
    received_on = business_date_for(occurred_at)
    try:
        receipt = Receipt.objects.create(
            actor=actor, occurred_at=occurred_at, business_date=received_on, **header
        )
    except IntegrityError as exc:  # the same folio posted at the same moment
        raise Conflict(_("This folio from this supplier is already recorded.")) from exc
    for data in lines:
        fields = dict(data)
        damaged = fields.pop("damaged", None)
        if not fields.get("package"):
            fields.pop("package_count", None)
        ingredient = ingredients[fields.pop("ingredient").pk]
        lot = None
        if ingredient.is_tracked:
            lot = StockLot.objects.create(
                ingredient=ingredient,
                package=fields.get("package"),
                qty_base=fields["qty_base"],
                unit_cost_base=(fields["line_total"] / fields["qty_base"]).quantize(
                    _UNIT_COST_QUANTUM, ROUND_HALF_UP
                ),
                received_on=received_on,
                expires_on=fields["expires_on"],
            )
        line = ReceiptLine.objects.create(receipt=receipt, ingredient=ingredient, lot=lot, **fields)
        if lot:
            _receiving_movement(
                lot,
                actor,
                receipt_line=line,
                occurred_at=occurred_at,
                business_date=received_on,
                correlation_id=receipt.correlation_id,
            )
        _remember_price(line)
        if damaged:  # paid for and received, then thrown away: both stay on record
            record_waste(
                actor=actor, ingredient=ingredient, lot=lot, occurred_at=occurred_at, **damaged
            )
    return receipt


@transaction.atomic
def void_receipt(receipt: Receipt, *, actor: User, note: str) -> Receipt:
    """Reverse everything the bill received. Refused once any of it has been used."""
    _lock(*receipt.lines.values_list("ingredient_id", flat=True))
    receipt = Receipt.objects.select_for_update().get(pk=receipt.pk)
    if receipt.voided_at:
        raise Conflict(_("This receipt is already void."))
    received = StockMovement.objects.filter(receipt_line__receipt=receipt, reversal__isnull=True)
    lots = received.values("lot_id")
    if WasteLog.objects.filter(voided_at__isnull=True, movements__lot_id__in=lots).exists():
        raise Conflict(
            _("Stock from this purchase is recorded as waste. Void that waste entry first.")
        )
    for movement in received.select_related("ingredient", "lot"):
        _reverse(movement, actor=actor, note=note)
    for line in receipt.lines.order_by("-pk"):
        _forget_price(line)
    receipt.voided_at = timezone.now()
    receipt.voided_by = actor
    receipt.save(update_fields=["voided_at", "voided_by", "updated_at"])
    return receipt


# ── waste ─────────────────────────────────────────────────────────────────


def waste_cost(movements: QuerySet[StockMovement]) -> Decimal | None:
    """Money in the movements, each at its own lot's cost. ``None`` if none is priced."""
    spent = movements.aggregate(
        value=Sum(F("delta_base") * F("unit_cost_base"), output_field=DecimalField())
    )["value"]
    return None if spent is None else (-spent).quantize(Decimal("0.01"), ROUND_HALF_UP)


def waste_summary(days: int) -> dict[str, Any]:
    """Money lost over the last ``days`` business days, voided entries left out."""
    since = current_business_date() - dt.timedelta(days=days - 1)
    wasted = StockMovement.objects.filter(
        waste_log__voided_at__isnull=True,
        waste_log__business_date__gte=since,
        reversal__isnull=True,
    )
    costs = [
        (reason, cost)
        for reason in WasteLog.Reason.values
        if (cost := waste_cost(wasted.filter(waste_log__reason=reason)))
    ]
    costs.sort(key=lambda row: row[1], reverse=True)
    return {
        "days": days,
        "total": sum((cost for _reason, cost in costs), Decimal("0.00")),
        "by_reason": [{"reason": reason, "cost": cost} for reason, cost in costs],
    }


def _as_read(qty: Decimal, base_unit: str) -> tuple[str, str]:
    """A base quantity the way a person says it: 2500 g is "2.5", "kg"."""
    unit = str(_("pieces")) if base_unit == "each" else base_unit
    large = {"g": "kg", "ml": "L"}.get(base_unit)
    if large and qty >= 1000:
        qty, unit = qty / 1000, large
    return f"{qty.normalize():f}", unit


@transaction.atomic
def record_waste(
    *,
    actor: User,
    ingredient: Ingredient,
    qty_base: Decimal,
    reason: str,
    occurred_at: dt.datetime,
    lot: StockLot | None = None,
    note: str = "",
) -> WasteLog:
    """Waste never exceeds what is on hand: a wrong balance is fixed by a count."""
    _lock(ingredient)
    # The calendar day, not the business day: a lot entered after midnight is already here.
    arrived = timezone.localdate(occurred_at)
    if lot and lot.received_on > arrived:
        raise ValidationError({"occurred_at": _("That lot had not arrived on this date.")})
    if lot:
        available = balance(lot=lot)
    else:
        later = lots_with_remaining().filter(ingredient=ingredient, received_on__gt=arrived)
        available = balance(ingredient=ingredient) - sum(
            (row.remaining for row in later),  # type: ignore[attr-defined]
            Decimal(0),
        )
    if qty_base > available:
        if not lot and qty_base <= balance(ingredient=ingredient):
            raise ValidationError({"occurred_at": _("Not enough of it had arrived by this date.")})
        amount, unit = _as_read(available, ingredient.base_unit)
        raise ValidationError(
            {
                "qty": _("Only %(qty)s %(unit)s in stock. Count it if that is wrong.")
                % {"qty": amount, "unit": unit}
            }
        )
    day = business_date_for(occurred_at)
    log = WasteLog.objects.create(
        ingredient=ingredient,
        lot=lot,
        qty_base=qty_base,
        reason=reason,
        note=note,
        actor=actor,
        occurred_at=occurred_at,
        business_date=day,
    )
    consume(
        ingredient,
        qty_base,
        lot=lot,
        received_by=arrived,
        # A dropped or damaged item is good stock unless someone says which lot it was.
        spare_expired_on=None if reason == WasteLog.Reason.EXPIRED else day,
        movement_type=StockMovement.Type.WASTE,
        waste_log=log,
        actor=actor,
        note=note,
        occurred_at=occurred_at,
        business_date=day,
        correlation_id=log.correlation_id,
    )
    return log


@transaction.atomic
def void_waste(log: WasteLog, *, actor: User, note: str) -> WasteLog:
    """Put back everything one waste entry took, across every lot it took it from."""
    _lock(log.ingredient_id)
    log = WasteLog.objects.select_for_update().get(pk=log.pk)
    if log.voided_at:
        raise Conflict(_("This waste entry is already void."))
    for movement in log.movements.filter(reversal__isnull=True).select_related("ingredient", "lot"):
        _reverse(movement, actor=actor, note=note)
    log.voided_at = timezone.now()
    log.voided_by = actor
    log.void_reason = note
    log.save(update_fields=["voided_at", "voided_by", "void_reason", "updated_at"])
    return log


# ── counts ────────────────────────────────────────────────────────────────


def _locked_count(count: StockCount, *states: str) -> StockCount:
    row = StockCount.objects.select_for_update().get(pk=count.pk)
    if row.state not in states:
        raise Conflict(_("The count is not in a state that allows this."))
    return row


def _set_lines(count: StockCount, lines: list[dict[str, Any]]) -> None:
    """Each figure is compared with what the ledger said when it was entered."""
    before = {row.ingredient_id: row for row in StockCountLine.objects.filter(count=count)}
    _lock(*(line["ingredient"] for line in lines))
    rows = [StockCountLine(count=count, **line) for line in lines]
    for row in rows:
        if row.counted_qty_base is None:
            continue
        old = before.get(row.ingredient_id)
        # shortcut: the same figure sent again keeps its first snapshot; to re-count to the
        # same number, clear the line first.
        if old and old.counted_qty_base == row.counted_qty_base:
            row.counted_at, row.theoretical_qty_base = old.counted_at, old.theoretical_qty_base
        else:
            row.counted_at = timezone.now()
            row.theoretical_qty_base = balance(ingredient=row.ingredient_id)
    StockCountLine.objects.filter(count=count).delete()
    StockCountLine.objects.bulk_create(rows)


@transaction.atomic
def create_count(*, name: str, lines: list[dict[str, Any]]) -> StockCount:
    try:
        count = StockCount.objects.create(name=name)
    except IntegrityError as exc:  # the one-draft constraint
        raise Conflict(_("There is already a count in draft.")) from exc
    # No lines given means the whole stockroom; a client's page of rows would miss some.
    _set_lines(count, lines or [{"ingredient": row} for row in tracked_stock()])
    return count


@transaction.atomic
def add_missing_lines(count: StockCount) -> StockCount:
    """Give a draft a blank line for each tracked ingredient it does not list."""
    count = _locked_count(count, StockCount.State.DRAFT)
    missing = tracked_stock().exclude(pk__in=count.lines.values("ingredient_id"))
    StockCountLine.objects.bulk_create(
        [StockCountLine(count=count, ingredient=row) for row in missing]
    )
    return count


@transaction.atomic
def update_count(
    count: StockCount, *, name: str | None = None, lines: list[dict[str, Any]] | None = None
) -> StockCount:
    count = _locked_count(count, StockCount.State.DRAFT)
    if name is not None:
        count.name = name
        count.save(update_fields=["name", "updated_at"])
    if lines is not None:
        _set_lines(count, lines)
    return count


@transaction.atomic
def submit_count(count: StockCount, *, actor: User) -> StockCount:
    """Work out the differences and close the count to edits."""
    count = _locked_count(count, StockCount.State.DRAFT)
    counted = list(count.lines.filter(counted_qty_base__isnull=False))
    if not counted:
        raise Conflict(_("Nothing has been counted yet."))
    for line in counted:
        line.variance_base = line.counted_qty_base - line.theoretical_qty_base  # type: ignore[operator]
        line.save(update_fields=["variance_base"])
    count.state = StockCount.State.SUBMITTED
    count.submitted_at = timezone.now()
    count.submitted_by = actor
    count.save(update_fields=["state", "submitted_at", "submitted_by", "updated_at"])
    return count


@transaction.atomic
def approve_count(count: StockCount, *, actor: User) -> StockCount:
    """Post the difference found at submit, keeping whatever happened since."""
    count = _locked_count(count, StockCount.State.SUBMITTED)
    lines = [line for line in count.lines.all() if line.variance_base]
    ingredients = _lock(*(line.ingredient_id for line in lines))
    counted_at = count.submitted_at or timezone.now()
    shared: dict[str, Any] = {
        "movement_type": StockMovement.Type.COUNT_ADJUST,
        "actor": actor,
        "occurred_at": counted_at,
        "business_date": business_date_for(counted_at),
        "correlation_id": uuid.uuid4(),
    }
    for line in lines:
        ingredient = ingredients[line.ingredient_id]
        variance: Decimal = line.variance_base  # type: ignore[assignment]
        # Another count or a reversal since then already changed what this one is correcting.
        if StockMovement.objects.filter(
            ingredient=ingredient,
            movement_type__in=(
                StockMovement.Type.COUNT_ADJUST,
                StockMovement.Type.CORRECTION,
            ),
            created_at__gt=line.counted_at,
        ).exists():
            raise Conflict(
                _("%(name)s was corrected after it was counted. Count it again.")
                % {"name": ingredient.name}
            )
        if variance > 0:
            StockMovement.objects.create(
                ingredient=ingredient,
                delta_base=variance,
                unit_cost_base=_unit_cost(ingredient, None),
                count_line=line,
                **shared,
            )
        elif -variance > balance(ingredient=ingredient):
            raise Conflict(
                _("%(name)s has less stock than the count found missing. Count it again.")
                % {"name": ingredient.name}
            )
        else:
            consume(ingredient, -variance, count_line=line, **shared)
    count.state = StockCount.State.APPROVED
    count.approved_at = timezone.now()
    count.approved_by = actor
    count.save(update_fields=["state", "approved_at", "approved_by", "updated_at"])
    return count


@transaction.atomic
def delete_count(count: StockCount, *, actor: User) -> None:
    """Only a count that has moved nothing can go."""
    count = _locked_count(count, StockCount.State.DRAFT, StockCount.State.SUBMITTED)
    if count.state == StockCount.State.SUBMITTED and not actor.has_perm("inventory.approve_count"):
        raise PermissionDenied
    StockCountLine.objects.filter(count=count).delete()
    count.delete()
