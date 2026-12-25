"""Catalog serializers.

Validation happens here *and* on the model. The serializer gives the API client
a per-field error; ``Model.full_clean`` protects the admin and any management
command. Neither is redundant -- they guard different doors.
"""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.utils.translation import gettext as _
from rest_framework import serializers

from apps.catalog.models import (
    BASE_UNIT_IMMUTABLE,
    UNIT_COST_DECIMAL_PLACES,
    UNIT_COST_MAX_DIGITS,
    Brand,
    Category,
    Ingredient,
    PurchasePackage,
    ingredient_invariants,
)
from apps.core.units import ENTRY_UNIT_CHOICES, BaseUnit, EntryUnit, UnitConversionError, to_base

#: The largest quantity the 14-digit, 3-place columns hold.
_MAX_QTY = Decimal("99999999999.999")


def _convert_entry(
    attrs: dict[str, Any], unit: EntryUnit, base: BaseUnit, density: Decimal | None
) -> None:
    """Turn amounts typed per ``unit`` into the base-unit amounts that are stored."""
    try:
        factor = to_base(Decimal(1), unit, base, density_g_per_ml=density)
    except UnitConversionError as exc:
        raise serializers.ValidationError({"entry_unit": str(exc)}) from exc

    for field in ("par_qty_base", "min_on_hand_base"):
        if field in attrs:
            converted = attrs[field] * factor
            if converted > _MAX_QTY:
                raise serializers.ValidationError({field: _("This quantity is too large.")})
            attrs[field] = converted.quantize(Decimal("0.001"), ROUND_HALF_UP)
    if "current_unit_cost" in attrs:
        quantum = Decimal(1).scaleb(-UNIT_COST_DECIMAL_PLACES)
        attrs["current_unit_cost"] = (attrs["current_unit_cost"] / factor).quantize(
            quantum, ROUND_HALF_UP
        )


def _spanish_name(max_length: int) -> serializers.CharField:
    """The one name a form edits, always the Spanish column (ADR-0012)."""
    return serializers.CharField(source="name_es", max_length=max_length)


class CategorySerializer(serializers.ModelSerializer[Category]):
    name = _spanish_name(100)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "sort_order", "active"]
        read_only_fields = ["id"]


class BrandSerializer(serializers.ModelSerializer[Brand]):
    class Meta:
        model = Brand
        fields = ["id", "name", "slug", "sort_order", "active"]
        read_only_fields = ["id"]


def sees_prices(request: Any) -> bool:
    """Buyers and whoever costs the menu; the kitchen reads the catalogue without prices."""
    user = getattr(request, "user", None)
    return user is not None and (
        user.has_perm("inventory.view_cost") or user.has_perm("sales.view_costing")
    )


class _PricesWithheld:
    """Blank ``price_fields`` for anyone who may not see them, and ignore them on
    write: that person's form holds no price, so it would save a blank over one."""

    price_fields: tuple[str, ...] = ()
    context: dict[str, Any]

    def to_representation(self, instance: Any) -> dict[str, Any]:
        data: dict[str, Any] = super().to_representation(instance)  # type: ignore[misc]
        if not sees_prices(self.context.get("request")):
            data.update({name: None for name in self.price_fields if name in data})
        return data

    def to_internal_value(self, data: Any) -> dict[str, Any]:
        attrs: dict[str, Any] = super().to_internal_value(data)  # type: ignore[misc]
        if not sees_prices(self.context.get("request")):
            for name in self.price_fields:
                attrs.pop(name, None)
        return attrs


class PurchasePackageSerializer(_PricesWithheld, serializers.ModelSerializer[PurchasePackage]):
    price_fields = ("last_price", "unit_cost_base")

    unit_cost_base = serializers.DecimalField(
        max_digits=UNIT_COST_MAX_DIGITS,
        decimal_places=UNIT_COST_DECIMAL_PLACES,
        read_only=True,
        help_text=_("Derived: last_price / qty_in_base."),
    )

    class Meta:
        model = PurchasePackage
        fields = [
            "id",
            "ingredient",
            "label",
            "qty_in_base",
            "last_price",
            "supplier_name",
            "active",
            "unit_cost_base",
        ]
        read_only_fields = ["id", "unit_cost_base"]


class PurchasePackageWriteSerializer(PurchasePackageSerializer):
    """Accepts a package size in a human unit and converts it once, here.

    "25 kg" is what somebody types. ``qty_in_base`` is what gets stored. The
    conversion is the only place a non-base unit exists.
    """

    qty = serializers.DecimalField(max_digits=14, decimal_places=4, write_only=True, required=False)
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES, write_only=True, required=False)

    class Meta(PurchasePackageSerializer.Meta):
        fields = [*PurchasePackageSerializer.Meta.fields, "qty", "unit"]
        extra_kwargs = {"qty_in_base": {"required": False}}

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        qty = attrs.pop("qty", None)
        unit = attrs.pop("unit", None)
        has_entry_pair = qty is not None and unit is not None

        # A partial update that mentions no size at all keeps the stored one.
        # The either/or rule below is about which *form* a size arrives in, so
        # applying it to a PATCH that carries none refused every price,
        # supplier and active-flag edit.
        if self.partial and qty is None and unit is None and "qty_in_base" not in attrs:
            return attrs

        if has_entry_pair == (attrs.get("qty_in_base") is not None):
            raise serializers.ValidationError(
                _("Supply either qty_in_base, or both qty and unit -- not both and not neither.")
            )

        if has_entry_pair:
            ingredient: Ingredient | None = attrs.get("ingredient") or getattr(
                self.instance, "ingredient", None
            )
            if ingredient is None:  # pragma: no cover - see below
                # Unreachable today: `ingredient` is a required serializer
                # field, so DRF rejects a payload without one before this runs,
                # and a partial update always has it on the instance. Kept
                # because a future nested or bulk writer would not go through
                # that field validation, and converting a quantity against no
                # ingredient must fail loudly rather than guess a base unit.
                raise serializers.ValidationError(
                    {"ingredient": _("An ingredient is required to convert a quantity.")}
                )
            try:
                attrs["qty_in_base"] = to_base(
                    Decimal(qty),
                    EntryUnit(unit),
                    ingredient.base_unit_enum,
                    density_g_per_ml=ingredient.density_g_per_ml,
                )
            except UnitConversionError as exc:
                raise serializers.ValidationError({"unit": str(exc)}) from exc
            # Set here, so the model's MinValueValidator never sees it.
            if not Decimal(0) < attrs["qty_in_base"] <= _MAX_QTY:
                raise serializers.ValidationError({"qty": _("This quantity is out of range.")})

        return attrs


class IngredientSerializer(_PricesWithheld, serializers.ModelSerializer[Ingredient]):
    price_fields = ("current_unit_cost",)
    name = _spanish_name(150)
    entry_unit = serializers.ChoiceField(
        choices=ENTRY_UNIT_CHOICES,
        write_only=True,
        required=False,
        help_text=_("The unit the cost and stock levels in this request are typed in."),
    )
    purchase_packages = PurchasePackageSerializer(many=True, read_only=True)
    dimension = serializers.SerializerMethodField()

    class Meta:
        model = Ingredient
        fields = [
            "id",
            "name",
            "category",
            "brand",
            "base_unit",
            "entry_unit",
            "dimension",
            "density_g_per_ml",
            "catch_weight",
            "current_unit_cost",
            "is_tracked",
            "is_produced",
            "default_shelf_life_days",
            "due_type",
            "count_frequency",
            "par_qty_base",
            "min_on_hand_base",
            "active",
            "purchase_packages",
        ]
        read_only_fields = ["id", "dimension", "purchase_packages"]

    def get_dimension(self, obj: Ingredient) -> str:
        return obj.dimension.value

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        base_unit_value = attrs.get("base_unit", getattr(self.instance, "base_unit", None))
        density = attrs.get("density_g_per_ml", getattr(self.instance, "density_g_per_ml", None))
        catch_weight = attrs.get("catch_weight", getattr(self.instance, "catch_weight", False))

        entry_unit = attrs.pop("entry_unit", None)

        if base_unit_value is None:  # pragma: no cover
            # Same reasoning: `base_unit` is required on create and always
            # present on an instance, so this cannot currently be reached.
            return attrs

        name = attrs.get("name_es")
        brand = attrs.get("brand", getattr(self.instance, "brand", None))
        if name is None and "brand" in attrs:
            name = getattr(self.instance, "name_es", None)
        taken: dict[str, Any] = {}
        if name is not None:
            twins = Ingredient.objects.filter(name_es__iexact=name, brand=brand)
            if self.instance is not None:
                twins = twins.exclude(pk=self.instance.pk)
            if twins.exists():
                taken["name"] = _(
                    "An ingredient with this name and brand already exists. "
                    "Add a batch to it instead."
                )

        # A retired record stays on the rows that have it, but takes no new ones.
        retired: dict[str, Any] = {}
        for relation in ("category", "brand"):
            chosen = attrs.get(relation)
            if chosen is None or chosen.active:
                continue
            if chosen.pk != getattr(self.instance, f"{relation}_id", None):
                retired[relation] = _("This record is inactive. Choose an active one.")

        # One copy of these rules, shared with Ingredient.clean(): the admin
        # and the API must refuse the same things for the same reasons.
        errors: dict[str, Any] = dict(
            ingredient_invariants(
                dimension=BaseUnit(base_unit_value).dimension,
                density_g_per_ml=density,
                catch_weight=catch_weight,
            )
        )

        if entry_unit is not None:
            _convert_entry(attrs, EntryUnit(entry_unit), BaseUnit(base_unit_value), density)

        errors.update(retired)
        errors.update(taken)

        # The base unit is immutable once anything is counted in it. The model raises on
        # save; surfacing it here gives the client a field-scoped error.
        if (
            self.instance is not None
            and self.instance.base_unit != base_unit_value
            and self.instance.has_quantities_in_base_unit()
        ):
            errors["base_unit"] = BASE_UNIT_IMMUTABLE

        if errors:
            raise serializers.ValidationError(errors)

        return attrs
