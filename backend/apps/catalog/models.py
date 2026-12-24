"""Catalog: what the pizzeria buys and keeps.

The stock ledger itself arrives in Slice 1. What lives here is the definition
of a thing -- its base unit, its density, how it is packaged for purchase --
because that is what the ledger will reference and what must be right before a
single movement is written.

One rule dominates this module: **an ingredient's base unit is immutable once
any movement references it.** grocy blocks the change; Odoo master permits it
as a pure relabel, which silently corrupts every historical quantity. The
enforcement lives in :meth:`Ingredient.clean`.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils.translation import gettext_lazy as _

from apps.core.units import BaseUnit, Dimension

# Base quantities: up to 99,999,999,999.999 in g, ml or each.
_QTY_MAX_DIGITS = 14
_QTY_DECIMAL_PLACES = 3

# Money: MXN, four decimal places so a unit cost derived from a pack price
# does not lose precision before it is rounded for display.
_MONEY_MAX_DIGITS = 14
_MONEY_DECIMAL_PLACES = 4
# A cost per gram needs more places than money: $28.55/kg is 0.02855 per gram.
UNIT_COST_DECIMAL_PLACES = 6
# Two more places than money, and two more digits so no whole part is lost.
UNIT_COST_MAX_DIGITS = 16

BASE_UNIT_IMMUTABLE = _(
    "The base unit cannot change once packages or stock movements are counted in it."
)


def ingredient_invariants(
    *, dimension: Dimension, density_g_per_ml: Decimal | None, catch_weight: bool
) -> dict[str, Any]:
    """The ingredient rules that depend only on the ingredient's own fields.

    Returned as field -> message rather than raised, because the two callers
    must raise different exception types from the same rules: the model raises
    Django's ValidationError, the serializer DRF's. Both used to carry their
    own copy of every rule and every message, which is two places to change
    and one place to forget.

    The base-unit-immutability rule is deliberately not here. Its *message* is
    shared as BASE_UNIT_IMMUTABLE, but its condition needs to know what the
    previous base unit was, and the two callers learn that differently.
    """
    errors: dict[str, Any] = {}

    # A density is meaningless on a countable item: a "piece" has no
    # intrinsic volume, so the ratio could never be applied.
    if density_g_per_ml is not None and dimension is Dimension.COUNT:
        errors["density_g_per_ml"] = _("A countable ingredient cannot have a density.")

    if catch_weight and dimension is not Dimension.COUNT:
        errors["catch_weight"] = _("Catch weight applies only to ingredients counted by the piece.")

    return errors


class SpanishNameMixin:
    """The API reads `name_es`, so a row saved through `name` alone must fill it."""

    def save(self, *args: Any, **kwargs: Any) -> None:
        if not getattr(self, "name_es", None):
            self.name_es = self.name  # type: ignore[attr-defined]
        super().save(*args, **kwargs)  # type: ignore[misc]


class Category(SpanishNameMixin, models.Model):
    """A grouping for ingredients and, later, menu products.

    Bilingual: ``name`` is registered with modeltranslation, which adds real
    ``name_es`` and ``name_en`` columns (see ADR-0003).
    """

    name = models.CharField(_("name"), max_length=100)
    slug = models.SlugField(_("slug"), max_length=120, unique=True)
    sort_order = models.PositiveSmallIntegerField(_("sort order"), default=100)
    active = models.BooleanField(_("active"), default=True)

    class Meta:
        verbose_name = _("category")
        verbose_name_plural = _("categories")
        ordering = ["sort_order", "slug"]
        permissions = [
            ("view_catalog", _("Can view the catalog")),
            ("manage_categories", _("Can create and edit categories")),
            ("manage_products", _("Can create and edit products and ingredients")),
            ("manage_units", _("Can edit units and densities")),
            ("manage_translations", _("Can edit translated content")),
        ]

    def __str__(self) -> str:
        return self.name


class Brand(models.Model):
    """Whose product an ingredient is. One name: a brand is not translated."""

    name = models.CharField(_("name"), max_length=100)
    slug = models.SlugField(_("slug"), max_length=120, unique=True)
    sort_order = models.PositiveSmallIntegerField(_("sort order"), default=100)
    active = models.BooleanField(_("active"), default=True)

    class Meta:
        verbose_name = _("brand")
        verbose_name_plural = _("brands")
        ordering = ["sort_order", "slug"]
        permissions = [("manage_brands", _("Can create and edit brands"))]

    def __str__(self) -> str:
        return self.name


class Ingredient(SpanishNameMixin, models.Model):
    """Something bought, stocked or produced, measured in exactly one base unit."""

    class DueType(models.TextChoices):
        BEST_BEFORE = "best_before", _("Best before")
        EXPIRY = "expiry", _("Expiry")

    class CountFrequency(models.TextChoices):
        DAILY = "daily", _("Daily")
        WEEKLY = "weekly", _("Weekly")
        NEVER = "never", _("Never")

    name = models.CharField(_("name"), max_length=150)
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="ingredients",
        null=True,
        blank=True,
        verbose_name=_("category"),
    )

    brand = models.ForeignKey(
        Brand,
        on_delete=models.PROTECT,
        related_name="ingredients",
        null=True,
        blank=True,
        verbose_name=_("brand"),
    )

    base_unit = models.CharField(
        _("base unit"),
        max_length=10,
        choices=[(u.value, u.value) for u in BaseUnit],
        help_text=_("Immutable once any stock movement references this ingredient."),
    )
    density_g_per_ml = models.DecimalField(
        _("density (g/ml)"),
        max_digits=8,
        decimal_places=5,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.00001"))],
        help_text=_("Required only to convert between weight and volume. One ratio suffices."),
    )
    catch_weight = models.BooleanField(
        _("catch weight"),
        default=False,
        help_text=_("Sold by the piece but priced by weight, so each piece differs."),
    )

    current_unit_cost = models.DecimalField(
        _("current unit cost"),
        validators=[MinValueValidator(Decimal("0"))],
        max_digits=UNIT_COST_MAX_DIGITS,
        decimal_places=UNIT_COST_DECIMAL_PLACES,
        default=Decimal("0"),
        help_text=_("Cost of one base unit, in MXN."),
    )

    is_tracked = models.BooleanField(
        _("tracked"),
        default=True,
        help_text=_("Untracked items are costed but hold no stock balance."),
    )
    is_produced = models.BooleanField(
        _("produced in house"),
        default=False,
        help_text=_("Output of a prep recipe rather than a purchase."),
    )

    default_shelf_life_days = models.PositiveSmallIntegerField(
        _("default shelf life (days)"), null=True, blank=True
    )
    due_type = models.CharField(
        _("due type"),
        max_length=20,
        choices=DueType.choices,
        default=DueType.BEST_BEFORE,
    )
    count_frequency = models.CharField(
        _("count frequency"),
        max_length=10,
        choices=CountFrequency.choices,
        default=CountFrequency.WEEKLY,
    )

    par_qty_base = models.DecimalField(
        _("par quantity"),
        validators=[MinValueValidator(Decimal("0"))],
        max_digits=_QTY_MAX_DIGITS,
        decimal_places=_QTY_DECIMAL_PLACES,
        default=Decimal("0"),
        help_text=_("Target quantity to hold, in base units."),
    )
    min_on_hand_base = models.DecimalField(
        _("minimum on hand"),
        validators=[MinValueValidator(Decimal("0"))],
        max_digits=_QTY_MAX_DIGITS,
        decimal_places=_QTY_DECIMAL_PLACES,
        default=Decimal("0"),
        help_text=_("Reorder threshold, in base units."),
    )

    active = models.BooleanField(_("active"), default=True)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        verbose_name = _("ingredient")
        verbose_name_plural = _("ingredients")
        ordering = ["name"]
        constraints = [
            # Same name under another brand is another ingredient; the same
            # name and brand is one, and its deliveries are lots of it.
            models.UniqueConstraint(
                Lower("name_es"),
                "brand",
                name="catalog_ingredient_unique_name_per_brand",
                nulls_distinct=False,
            ),
            models.CheckConstraint(
                condition=models.Q(density_g_per_ml__isnull=True)
                | models.Q(density_g_per_ml__gt=0),
                name="catalog_ingredient_density_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(par_qty_base__gte=0) & models.Q(min_on_hand_base__gte=0),
                name="catalog_ingredient_levels_non_negative",
            ),
            models.CheckConstraint(
                condition=models.Q(current_unit_cost__gte=0),
                name="catalog_ingredient_cost_non_negative",
            ),
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def base_unit_enum(self) -> BaseUnit:
        return BaseUnit(self.base_unit)

    @property
    def dimension(self) -> Dimension:
        return self.base_unit_enum.dimension

    def clean(self) -> None:
        """Validate the invariants a CHECK constraint cannot express."""
        super().clean()
        errors: dict[str, Any] = dict(
            ingredient_invariants(
                dimension=self.dimension,
                density_g_per_ml=self.density_g_per_ml,
                catch_weight=self.catch_weight,
            )
        )

        if self._base_unit_changed_under_history():
            errors["base_unit"] = BASE_UNIT_IMMUTABLE

        if errors:
            raise ValidationError(errors)

    def _base_unit_changed_under_history(self) -> bool:
        """True when this save would relabel quantities already counted in the unit."""
        # django-stubs types `pk` as non-optional, so it calls this branch
        # unreachable. It is not: an unsaved instance has pk None, and that is
        # exactly the case where there is no history to protect.
        if self.pk is None:
            return False  # type: ignore[unreachable]

        previous = type(self).objects.filter(pk=self.pk).values_list("base_unit", flat=True).first()
        if previous == self.base_unit:
            return False
        return self.has_quantities_in_base_unit()

    def has_quantities_in_base_unit(self) -> bool:
        """Anything counted in the base unit: stock, receipt or count lines, or packages."""
        for relation in ("stock_movements", "lots", "receipt_lines", "count_lines"):
            rows = getattr(self, relation, None)
            if rows is not None and rows.exists():
                return True
        return PurchasePackage.objects.filter(ingredient_id=self.pk).exists()


class PurchasePackage(models.Model):
    """How an ingredient is sold to us: "25 kg sack", "caja de 12 latas".

    There is no Supplier model. A supplier name is a string on the package and
    on the receipt, because a single pizzeria buying from four supermarkets
    gains nothing from supplier records it would have to maintain.
    """

    ingredient = models.ForeignKey(
        Ingredient,
        on_delete=models.PROTECT,
        related_name="purchase_packages",
        verbose_name=_("ingredient"),
    )
    label = models.CharField(_("label"), max_length=120, help_text=_('For example "25 kg sack".'))
    qty_in_base = models.DecimalField(
        _("quantity in base units"),
        max_digits=_QTY_MAX_DIGITS,
        decimal_places=_QTY_DECIMAL_PLACES,
        validators=[MinValueValidator(Decimal("0.001"))],
        help_text=_("How many base units one package contains."),
    )
    last_price = models.DecimalField(
        _("last price"),
        validators=[MinValueValidator(Decimal("0"))],
        max_digits=_MONEY_MAX_DIGITS,
        decimal_places=_MONEY_DECIMAL_PLACES,
        null=True,
        blank=True,
        help_text=_("Most recent price paid for one package, in MXN."),
    )
    supplier_name = models.CharField(_("supplier"), max_length=120, blank=True)
    active = models.BooleanField(_("active"), default=True)

    created_at = models.DateTimeField(_("created at"), auto_now_add=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        verbose_name = _("purchase package")
        verbose_name_plural = _("purchase packages")
        ordering = ["ingredient__name", "label"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(qty_in_base__gt=0),
                name="catalog_purchasepackage_qty_positive",
            ),
            models.CheckConstraint(
                condition=models.Q(last_price__isnull=True) | models.Q(last_price__gte=0),
                name="catalog_purchasepackage_price_non_negative",
            ),
            models.UniqueConstraint(
                fields=["ingredient", "label"],
                name="catalog_purchasepackage_unique_label_per_ingredient",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.ingredient.name}: {self.label}"

    @property
    def unit_cost_base(self) -> Decimal | None:
        """Cost of one base unit implied by this package's last price."""
        if self.last_price is None or self.qty_in_base <= 0:
            return None
        return self.last_price / self.qty_in_base
