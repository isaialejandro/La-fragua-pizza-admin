"""Stock that has been received, lot by lot.

A lot records what arrived: how much, when, and when it expires. It never
stores what is left. Slice 1's append-only movements will reference these rows
and the balance will be their sum (ADR-0001).
"""

from __future__ import annotations

from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import models
from django.utils.translation import gettext_lazy as _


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
    received_on = models.DateField(_("received on"))
    expires_on = models.DateField(_("expires on"))
    active = models.BooleanField(
        _("in stock"), default=True, help_text=_("Off once the lot is used up or thrown away.")
    )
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
        indexes = [models.Index(fields=["active", "expires_on"])]

    def __str__(self) -> str:
        return f"{self.ingredient}: {self.qty_base} ({self.expires_on})"
