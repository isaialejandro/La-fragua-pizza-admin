"""Stock lots and the append-only movement ledger.

A lot records what arrived: how much, when, and when it expires. It never
stores what is left: every change is a signed movement and a balance is their
sum (ADR-0001).
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, NoReturn

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _

from apps.core.business_date import current_business_date
from apps.core.models import OperationalModel, TimeStampedModel


class StockLot(models.Model):
    ingredient = models.ForeignKey(
        "catalog.Ingredient",
        on_delete=models.PROTECT,
        related_name="lots",
        verbose_name=_("ingredient"),
    )
    package = models.ForeignKey(
        "catalog.PurchasePackage",
        on_delete=models.PROTECT,
        related_name="lots",
        null=True,
        blank=True,
        verbose_name=_("purchase package"),
    )
    qty_base = models.DecimalField(
        _("quantity received, in base units"),
        max_digits=14,
        decimal_places=3,
        validators=[MinValueValidator(Decimal("0.001"))],
    )
    unit_cost_base = models.DecimalField(
        _("cost of one base unit"), max_digits=16, decimal_places=6, null=True, blank=True
    )
    received_on = models.DateField(_("received on"))
    expires_on = models.DateField(_("expires on"))
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        verbose_name = _("stock lot")
        verbose_name_plural = _("stock lots")
        ordering = ["expires_on", "received_on", "pk"]
        default_permissions = ()
        permissions = [
            ("view_stock", _("Can view stock lots")),
            ("register_purchase", _("Can register received stock")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(qty_base__gt=0), name="inventory_lot_qty_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(expires_on__gte=models.F("received_on")),
                name="inventory_lot_expires_after_receipt",
            ),
        ]
        indexes = [models.Index(fields=["expires_on"])]

    def __str__(self) -> str:
        return f"{self.ingredient}: {self.qty_base} ({self.expires_on})"


class LedgerIsAppendOnly(RuntimeError):
    """Somebody tried to edit or remove a movement. Append a correction instead."""


def _refuse(*args: Any, **kwargs: Any) -> NoReturn:
    raise LedgerIsAppendOnly("Stock movements are append-only; post a reversal instead.")


class MovementQuerySet(models.QuerySet["StockMovement"]):
    update = _refuse
    delete = _refuse


class StockMovement(OperationalModel):
    """One signed change to an ingredient's stock, in its base unit."""

    class Type(models.TextChoices):
        PURCHASE_RECEIVE = "purchase_receive", _("Received")
        WASTE = "waste", _("Waste")
        COUNT_ADJUST = "count_adjust", _("Count adjustment")
        CORRECTION = "correction", _("Correction")

    ingredient = models.ForeignKey(
        "catalog.Ingredient", on_delete=models.PROTECT, related_name="stock_movements"
    )
    lot = models.ForeignKey(
        StockLot, on_delete=models.PROTECT, related_name="movements", null=True, blank=True
    )
    delta_base = models.DecimalField(_("change, in base units"), max_digits=14, decimal_places=3)
    movement_type = models.CharField(_("type"), max_length=20, choices=Type.choices)
    unit_cost_base = models.DecimalField(
        _("cost of one base unit"), max_digits=16, decimal_places=6, null=True, blank=True
    )
    # Empty only for rows a migration wrote.
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    note = models.CharField(_("note"), max_length=200, blank=True)
    reverses = models.OneToOneField(
        "self", on_delete=models.PROTECT, related_name="reversal", null=True, blank=True
    )
    # What posted the row. A loose lot and a reversal have none of these.
    receipt_line = models.ForeignKey(
        "ReceiptLine", on_delete=models.PROTECT, related_name="movements", null=True, blank=True
    )
    waste_log = models.ForeignKey(
        "WasteLog", on_delete=models.PROTECT, related_name="movements", null=True, blank=True
    )
    count_line = models.ForeignKey(
        "StockCountLine", on_delete=models.PROTECT, related_name="movements", null=True, blank=True
    )

    objects = MovementQuerySet.as_manager()

    class Meta:
        verbose_name = _("stock movement")
        verbose_name_plural = _("stock movements")
        ordering = ["-pk"]
        default_permissions = ()
        permissions = [
            ("view_cost", _("Can see stock costs")),
            ("adjust_stock", _("Can reverse and correct stock movements")),
        ]
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(delta_base=0), name="inventory_movement_delta_not_zero"
            ),
        ]
        indexes = [models.Index(fields=["ingredient", "business_date"])]

    def __str__(self) -> str:
        return f"{self.ingredient}: {self.delta_base} ({self.movement_type})"

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            _refuse()
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> NoReturn:
        _refuse()


_ACTOR = settings.AUTH_USER_MODEL


class Receipt(OperationalModel):
    """A supplier's bill. Posted whole; a wrong one is voided, never edited."""

    supplier_name = models.CharField(_("supplier"), max_length=120)
    folio = models.CharField(_("folio"), max_length=60, blank=True)
    tax_total = models.DecimalField(_("tax"), max_digits=14, decimal_places=2, default=Decimal(0))
    total = models.DecimalField(_("total"), max_digits=14, decimal_places=2)
    note = models.CharField(_("note"), max_length=200, blank=True)
    actor = models.ForeignKey(_ACTOR, on_delete=models.PROTECT, related_name="+")
    voided_at = models.DateTimeField(_("voided at"), null=True, blank=True)
    voided_by = models.ForeignKey(
        _ACTOR, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )

    class Meta:
        verbose_name = _("receipt")
        verbose_name_plural = _("receipts")
        ordering = ["-pk"]
        default_permissions = ()
        constraints = [
            models.CheckConstraint(
                condition=models.Q(total__gte=0, tax_total__gte=0),
                name="inventory_receipt_amounts_non_negative",
            ),
            models.UniqueConstraint(
                Lower("supplier_name"),
                Lower("folio"),
                condition=~models.Q(folio="") & models.Q(voided_at__isnull=True),
                name="inventory_receipt_unique_folio_per_supplier",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.supplier_name} {self.folio}".strip()


class ReceiptLine(models.Model):
    receipt = models.ForeignKey(Receipt, on_delete=models.PROTECT, related_name="lines")
    ingredient = models.ForeignKey(
        "catalog.Ingredient", on_delete=models.PROTECT, related_name="receipt_lines"
    )
    package = models.ForeignKey(
        "catalog.PurchasePackage",
        on_delete=models.PROTECT,
        related_name="+",
        null=True,
        blank=True,
    )
    qty_base = models.DecimalField(_("quantity, in base units"), max_digits=14, decimal_places=3)
    line_total = models.DecimalField(_("line total"), max_digits=12, decimal_places=2)
    package_count = models.PositiveIntegerField(null=True, blank=True)
    # The catalogue prices this line replaced, so that voiding it can put them back.
    replaced_unit_cost = models.DecimalField(max_digits=18, decimal_places=8, null=True, blank=True)
    replaced_package_price = models.DecimalField(
        max_digits=18, decimal_places=8, null=True, blank=True
    )
    expires_on = models.DateField(_("expires on"), null=True, blank=True)
    # Empty for an ingredient that holds no stock.
    lot = models.OneToOneField(
        StockLot, on_delete=models.PROTECT, related_name="receipt_line", null=True, blank=True
    )

    class Meta:
        ordering = ["pk"]
        default_permissions = ()
        constraints = [
            models.CheckConstraint(
                condition=models.Q(qty_base__gt=0, line_total__gte=0),
                name="inventory_receipt_line_amounts_valid",
            )
        ]

    def __str__(self) -> str:
        return f"{self.receipt}: {self.ingredient}"


class WasteLog(OperationalModel):
    class Reason(models.TextChoices):
        SPOILAGE = "spoilage", _("Spoilage")
        OVERPRODUCTION = "overproduction", _("Overproduction")
        QUALITY = "quality", _("Quality")
        DROPPED = "dropped", _("Dropped")
        PREP_ERROR = "prep_error", _("Preparation error")
        EXPIRED = "expired", _("Expired")
        THEFT = "theft", _("Theft")
        INTERNAL_USE = "internal_use", _("Internal use")

    ingredient = models.ForeignKey("catalog.Ingredient", on_delete=models.PROTECT, related_name="+")
    lot = models.ForeignKey(
        StockLot, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    qty_base = models.DecimalField(_("quantity, in base units"), max_digits=14, decimal_places=3)
    reason = models.CharField(_("reason"), max_length=20, choices=Reason.choices)
    note = models.CharField(_("note"), max_length=200, blank=True)
    actor = models.ForeignKey(_ACTOR, on_delete=models.PROTECT, related_name="+")
    voided_at = models.DateTimeField(null=True, blank=True)
    voided_by = models.ForeignKey(
        _ACTOR, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    void_reason = models.CharField(
        _("reason for voiding"), max_length=200, blank=True, db_default=""
    )

    class Meta:
        verbose_name = _("waste entry")
        verbose_name_plural = _("waste entries")
        ordering = ["-pk"]
        default_permissions = ()
        permissions = [("register_waste", _("Can register waste"))]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(qty_base__gt=0), name="inventory_waste_qty_positive"
            )
        ]

    def __str__(self) -> str:
        return f"{self.ingredient}: {self.qty_base} ({self.reason})"


class StockCount(TimeStampedModel):
    """A physical count. Nothing moves until it is approved."""

    class State(models.TextChoices):
        DRAFT = "draft", _("Draft")
        SUBMITTED = "submitted", _("Submitted")
        APPROVED = "approved", _("Approved")

    name = models.CharField(_("name"), max_length=100)
    state = models.CharField(_("state"), max_length=10, choices=State.choices, default=State.DRAFT)
    business_date = models.DateField(_("business date"), default=current_business_date)
    submitted_at = models.DateTimeField(null=True, blank=True)
    submitted_by = models.ForeignKey(
        _ACTOR, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(
        _ACTOR, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )

    class Meta:
        verbose_name = _("stock count")
        verbose_name_plural = _("stock counts")
        ordering = ["-pk"]
        default_permissions = ()
        permissions = [
            ("perform_count", _("Can count stock")),
            ("approve_count", _("Can approve a stock count")),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["state"],
                condition=models.Q(state="draft"),
                name="inventory_count_one_draft",
            )
        ]

    def __str__(self) -> str:
        return self.name


class StockCountLine(models.Model):
    count = models.ForeignKey(StockCount, on_delete=models.PROTECT, related_name="lines")
    ingredient = models.ForeignKey(
        "catalog.Ingredient", on_delete=models.PROTECT, related_name="count_lines"
    )
    # Empty means not counted. Zero has to be typed.
    counted_qty_base = models.DecimalField(max_digits=14, decimal_places=3, null=True, blank=True)
    # When the figure was entered, and what the ledger said right then.
    counted_at = models.DateTimeField(null=True, blank=True)
    theoretical_qty_base = models.DecimalField(
        max_digits=18, decimal_places=3, null=True, blank=True
    )
    variance_base = models.DecimalField(max_digits=18, decimal_places=3, null=True, blank=True)

    class Meta:
        ordering = ["pk"]
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(
                fields=["count", "ingredient"], name="inventory_count_line_one_per_ingredient"
            )
        ]

    def __str__(self) -> str:
        return f"{self.count}: {self.ingredient}"
