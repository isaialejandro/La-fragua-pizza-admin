"""Catalog serializers.

Validation happens here *and* on the model. The serializer gives the API client
a per-field error; ``Model.full_clean`` protects the admin and any management
command. Neither is redundant -- they guard different doors.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.utils.translation import gettext as _
from rest_framework import serializers

from apps.catalog.models import (
    BASE_UNIT_IMMUTABLE,
    Category,
    Ingredient,
    PurchasePackage,
    ingredient_invariants,
)
from apps.core.units import BaseUnit, EntryUnit, UnitConversionError, to_base


class CategorySerializer(serializers.ModelSerializer[Category]):
    class Meta:
        model = Category
        fields = ["id", "name", "name_es", "name_en", "slug", "sort_order", "active"]
        read_only_fields = ["id"]


class PurchasePackageSerializer(serializers.ModelSerializer[PurchasePackage]):
    unit_cost_base = serializers.DecimalField(
        max_digits=14,
        decimal_places=4,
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
    unit = serializers.ChoiceField(
        choices=[(u.value, u.value) for u in EntryUnit], write_only=True, required=False
    )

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

        return attrs


class IngredientSerializer(serializers.ModelSerializer[Ingredient]):
    purchase_packages = PurchasePackageSerializer(many=True, read_only=True)
    dimension = serializers.SerializerMethodField()

    class Meta:
        model = Ingredient
        fields = [
            "id",
            "name",
            "name_es",
            "name_en",
            "category",
            "base_unit",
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

        if base_unit_value is None:  # pragma: no cover
            # Same reasoning: `base_unit` is required on create and always
            # present on an instance, so this cannot currently be reached.
            return attrs

        # One copy of these rules, shared with Ingredient.clean(): the admin
        # and the API must refuse the same things for the same reasons.
        errors: dict[str, Any] = dict(
            ingredient_invariants(
                dimension=BaseUnit(base_unit_value).dimension,
                density_g_per_ml=density,
                catch_weight=catch_weight,
            )
        )

        # The base unit is immutable once movements exist. The model raises on
        # save; surfacing it here gives the client a field-scoped error.
        if (
            self.instance is not None
            and self.instance.base_unit != base_unit_value
            and self._has_movements(self.instance)
        ):
            errors["base_unit"] = BASE_UNIT_IMMUTABLE

        if errors:
            raise serializers.ValidationError(errors)

        return attrs

    @staticmethod
    def _has_movements(ingredient: Ingredient) -> bool:
        movements = getattr(ingredient, "stock_movements", None)
        return bool(movements.exists()) if movements is not None else False
