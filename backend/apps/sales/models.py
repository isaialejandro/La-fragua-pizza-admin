"""What is sold, what it costs, and the orders taken (docs/specs/product-costing.md).

Three kinds of row. Products and options are master data: edited and deactivated.
Parameters and prices are histories: a change is a new row. Orders are facts: they
carry copies of every figure, so no later change can rewrite a sale (ADR-0016).
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any, NoReturn

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _

from apps.core.models import OperationalModel, TimeStampedModel, UuidPrimaryKeyModel

_ACTOR = settings.AUTH_USER_MODEL


class HistoryIsAppendOnly(RuntimeError):
    """A price, a parameter value or an order was about to be rewritten."""


class AppendOnlyQuerySet(models.QuerySet[Any]):
    def update(self, **kwargs: Any) -> NoReturn:
        raise HistoryIsAppendOnly("Add a new row instead.")

    def delete(self) -> NoReturn:
        raise HistoryIsAppendOnly("Add a new row instead.")


class AppendOnlyModel(models.Model):
    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        abstract = True

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not self._state.adding:
            raise HistoryIsAppendOnly("Add a new row instead.")
        super().save(*args, **kwargs)

    def delete(self, *args: Any, **kwargs: Any) -> NoReturn:
        raise HistoryIsAppendOnly("Add a new row instead.")


class ParameterValue(AppendOnlyModel):
    """One row of the calculation base table: a value and the day it starts."""

    class Key(models.TextChoices):
        IVA_PERCENT = "iva_percent", _("IVA (%)")
        DAILY_WAGE = "daily_wage", _("Daily kitchen wage")
        WEEKLY_HOURS = "weekly_hours", _("Hours in the working week")
        INTEGRATION_FACTOR = "integration_factor", _("Integration factor")
        BURDEN_PERCENT = "burden_percent", _("Employer contributions (%)")
        KWH_PRICE = "kwh_price", _("Price per kWh")
        WATER_PRICE_M3 = "water_price_m3", _("Price of water per m³")
        MARKUP_PERCENT = "markup_percent", _("General markup on cost (%)")
        ROUNDING_STEP = "rounding_step", _("Round the price up to")

    class Source(models.TextChoices):
        DEFAULT = "default", _("Default")
        CUSTOM = "custom", _("Custom")

    key = models.CharField(max_length=30, choices=Key.choices)
    source = models.CharField(max_length=10, choices=Source.choices)
    # Null on a custom row: from that day, go back to the default.
    value = models.DecimalField(max_digits=12, decimal_places=4, null=True, blank=True)
    effective_from = models.DateField()
    note = models.CharField(max_length=200, blank=True)
    actor = models.ForeignKey(
        _ACTOR, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-effective_from", "-pk"]
        default_permissions = ()
        indexes = [
            models.Index(
                fields=["key", "source", "-effective_from", "-id"], name="sales_param_latest_idx"
            )
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(value__gte=0) | models.Q(value__isnull=True, source="custom"),
                name="sales_parameter_value_valid",
            )
        ]

    def __str__(self) -> str:
        return f"{self.key} {self.source} {self.effective_from}"


class MenuCategory(models.TextChoices):
    PIZZA = "pizza", _("Pizza")
    STARTER = "starter", _("Starter")
    PASTA = "pasta", _("Pasta")
    DRINK = "drink", _("Drink")
    DESSERT = "dessert", _("Dessert")


class SaleProduct(TimeStampedModel):
    """Something on the menu, with what one batch of it takes to make."""

    name = models.CharField(_("name"), max_length=100)
    category = models.CharField(_("category"), max_length=10, choices=MenuCategory.choices)
    available = models.BooleanField(_("available today"), default=True)
    active = models.BooleanField(_("active"), default=True)

    batch_yield = models.PositiveIntegerField(
        _("units per batch"),
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(10_000)],
    )
    labor_minutes = models.PositiveIntegerField(
        _("kitchen minutes per batch"), default=0, validators=[MaxValueValidator(10_000)]
    )
    kwh = models.DecimalField(
        _("electricity per batch (kWh)"),
        max_digits=8,
        decimal_places=3,
        default=Decimal(0),
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(Decimal(10_000))],
    )
    water_litres = models.DecimalField(
        _("water per batch (L)"),
        max_digits=9,
        decimal_places=3,
        default=Decimal(0),
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(Decimal(100_000))],
    )
    markup_percent = models.DecimalField(
        _("markup on cost (%)"),
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(Decimal(2000))],
        help_text=_("Blank: the general markup applies."),
    )

    class Meta:
        verbose_name = _("sale product")
        verbose_name_plural = _("sale products")
        ordering = ["name", "pk"]
        default_permissions = ()
        permissions = [
            ("view_menu", _("Can see the menu and its prices")),
            ("view_costing", _("Can see costs, margins and calculation parameters")),
            ("manage_costing", _("Can edit products, costs and calculation parameters")),
            ("manage_prices", _("Can publish selling prices")),
        ]
        constraints = [
            models.UniqueConstraint(Lower("name"), name="sales_product_unique_name"),
            models.CheckConstraint(
                condition=models.Q(batch_yield__gte=1, kwh__gte=0, water_litres__gte=0),
                name="sales_product_batch_valid",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class ExpenseType(TimeStampedModel):
    """Gas, packaging, rent: the owner's own list of other costs."""

    name = models.CharField(_("name"), max_length=60)
    active = models.BooleanField(_("active"), default=True)

    class Meta:
        verbose_name = _("expense type")
        verbose_name_plural = _("expense types")
        ordering = ["name", "pk"]
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(Lower("name"), name="sales_expense_type_unique_name")
        ]

    def __str__(self) -> str:
        return self.name


class CostLine(models.Model):
    """A cost of a product: pesos typed by a person, or an ingredient at its current cost."""

    class Kind(models.TextChoices):
        BASE = "base", _("Base cost")
        EXPENSE = "expense", _("Other expense")

    class Basis(models.TextChoices):
        UNIT = "unit", _("Per unit")
        BATCH = "batch", _("Per batch")

    product = models.ForeignKey(SaleProduct, on_delete=models.PROTECT, related_name="cost_lines")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    basis = models.CharField(max_length=10, choices=Basis.choices)
    description = models.CharField(_("description"), max_length=100, blank=True)
    amount = models.DecimalField(
        _("amount"), max_digits=12, decimal_places=4, null=True, blank=True
    )
    expense_type = models.ForeignKey(
        ExpenseType, on_delete=models.PROTECT, related_name="cost_lines", null=True, blank=True
    )
    ingredient = models.ForeignKey(
        "catalog.Ingredient",
        on_delete=models.PROTECT,
        related_name="cost_lines",
        null=True,
        blank=True,
    )
    qty_base = models.DecimalField(
        _("quantity, in base units"), max_digits=14, decimal_places=3, null=True, blank=True
    )

    class Meta:
        ordering = ["pk"]
        default_permissions = ()
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gte=0, ingredient__isnull=True, qty_base__isnull=True)
                | models.Q(amount__isnull=True, ingredient__isnull=False, qty_base__gt=0),
                name="sales_cost_line_amount_or_ingredient",
            ),
            models.CheckConstraint(
                condition=models.Q(kind="base", expense_type__isnull=True)
                | models.Q(kind="expense", expense_type__isnull=False),
                name="sales_cost_line_expense_has_type",
            ),
        ]

    def __str__(self) -> str:
        return self.label

    @property
    def label(self) -> str:
        source = self.expense_type or self.ingredient
        return self.description or (source.name if source else "")


class PricePublication(AppendOnlyModel):
    """The menu price from a moment on. The latest row is the price."""

    product = models.ForeignKey(SaleProduct, on_delete=models.PROTECT, related_name="prices")
    price = models.DecimalField(_("price, IVA included"), max_digits=8, decimal_places=2)
    breakdown = models.JSONField()
    actor = models.ForeignKey(_ACTOR, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-pk"]
        default_permissions = ()
        constraints = [
            models.CheckConstraint(condition=models.Q(price__gt=0), name="sales_price_positive")
        ]

    def __str__(self) -> str:
        return f"{self.product}: {self.price}"


class MenuOption(TimeStampedModel):
    """A size or an extra, with what it adds to the price and to the cost."""

    class Kind(models.TextChoices):
        SIZE = "size", _("Size")
        EXTRA = "extra", _("Extra")

    category = models.CharField(_("category"), max_length=10, choices=MenuCategory.choices)
    kind = models.CharField(_("kind"), max_length=10, choices=Kind.choices)
    name = models.CharField(_("name"), max_length=60)
    price = models.DecimalField(
        _("adds to the price, IVA included"),
        max_digits=8,
        decimal_places=2,
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(Decimal(10_000))],
    )
    cost = models.DecimalField(
        _("adds to the cost"),
        max_digits=10,
        decimal_places=4,
        validators=[MinValueValidator(Decimal(0)), MaxValueValidator(Decimal(10_000))],
    )
    active = models.BooleanField(_("active"), default=True)

    class Meta:
        verbose_name = _("menu option")
        verbose_name_plural = _("menu options")
        ordering = ["category", "-kind", "price", "pk"]
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(
                "category", "kind", Lower("name"), name="sales_option_unique_name"
            ),
            models.CheckConstraint(
                condition=models.Q(price__gte=0, cost__gte=0),
                name="sales_option_amounts_non_negative",
            ),
        ]

    def __str__(self) -> str:
        return self.name


class Device(UuidPrimaryKeyModel):
    """A browser that sells. It mints its own id; the server numbers it on its first sale."""

    number = models.PositiveIntegerField(unique=True)
    last_folio = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["number"]
        default_permissions = ()

    def __str__(self) -> str:
        return f"T{self.number}"


class Order(AppendOnlyModel, UuidPrimaryKeyModel, OperationalModel):
    """A registered order. Its figures are final; a mistake is voided, not edited."""

    class Type(models.TextChoices):
        TABLE = "table", _("Table")
        TOGO = "togo", _("To go")
        DELIVERY = "delivery", _("Delivery")

    class Payment(models.TextChoices):
        CASH = "cash", _("Cash")
        CARD = "card", _("Card")
        TRANSFER = "transfer", _("Transfer")

    device = models.ForeignKey(Device, on_delete=models.PROTECT, related_name="orders")
    # The device's number and its own count (T2-00042), so two devices cannot collide.
    folio = models.CharField(_("folio"), max_length=20, unique=True)
    order_type = models.CharField(max_length=10, choices=Type.choices)
    table = models.CharField(max_length=10, blank=True)
    customer_name = models.CharField(max_length=100, blank=True)
    address = models.CharField(max_length=300, blank=True)
    kitchen_note = models.CharField(max_length=300, blank=True)
    payment_method = models.CharField(max_length=10, choices=Payment.choices)

    iva_percent = models.DecimalField(max_digits=5, decimal_places=2)
    discount_percent = models.PositiveSmallIntegerField(default=0)
    tip_percent = models.PositiveSmallIntegerField(default=0)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    discount = models.DecimalField(max_digits=12, decimal_places=2)
    tax = models.DecimalField(max_digits=12, decimal_places=2)
    tip = models.DecimalField(max_digits=12, decimal_places=2)
    total = models.DecimalField(max_digits=12, decimal_places=2)
    actor = models.ForeignKey(_ACTOR, on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = _("order")
        verbose_name_plural = _("orders")
        ordering = ["-occurred_at", "-pk"]
        default_permissions = ()
        permissions = [
            ("create_order", _("Can take orders and see them")),
            ("apply_discount", _("Can discount an order")),
            ("void_ticket", _("Can void a registered order")),
        ]
        indexes = [models.Index(fields=["-occurred_at", "-id"], name="sales_order_latest_idx")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0, discount__gte=0, tax__gte=0, tip__gte=0)
                & models.Q(total=models.F("subtotal") - models.F("discount") + models.F("tip")),
                name="sales_order_amounts_add_up",
            )
        ]

    def __str__(self) -> str:
        return self.folio


class OrderVoid(AppendOnlyModel, OperationalModel):
    """An order that no longer counts. A row beside it, so its figures stay as sold."""

    order = models.OneToOneField(Order, on_delete=models.PROTECT, related_name="void")
    reason = models.CharField(_("reason"), max_length=200)
    actor = models.ForeignKey(_ACTOR, on_delete=models.PROTECT, related_name="+")

    class Meta:
        default_permissions = ()
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(reason=""), name="sales_order_void_has_reason"
            )
        ]

    def __str__(self) -> str:
        return f"{self.order}: {self.reason}"


class OrderLine(AppendOnlyModel, UuidPrimaryKeyModel):
    """No cost column on purpose: whoever reads an order cannot be shown one."""

    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="lines")
    position = models.PositiveSmallIntegerField()
    product = models.ForeignKey(SaleProduct, on_delete=models.PROTECT, related_name="+")
    name = models.CharField(max_length=100)
    options = models.JSONField(default=list)
    note = models.CharField(max_length=200, blank=True)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["position"]
        default_permissions = ()
        constraints = [
            models.UniqueConstraint(
                fields=["order", "position"], name="sales_order_line_unique_position"
            ),
            models.CheckConstraint(
                condition=models.Q(quantity__gte=1, unit_price__gte=0),
                name="sales_order_line_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} x {self.name}"


class OrderLineCost(AppendOnlyModel):
    """What one unit of the line cost when it was sold, with the parameters used."""

    line = models.OneToOneField(OrderLine, on_delete=models.PROTECT, related_name="cost")
    breakdown = models.JSONField()
    parameters = models.JSONField()

    class Meta:
        default_permissions = ()

    def __str__(self) -> str:
        return str(self.line)
