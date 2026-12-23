"""Lot serializers. A quantity arrives in a human unit and is converted once."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from apps.catalog.models import Ingredient, PurchasePackage
from apps.core.business_date import business_date_for
from apps.core.units import ENTRY_UNIT_CHOICES, EntryUnit, UnitConversionError, to_base
from apps.inventory.models import StockLot

#: How many days before expiry a lot starts to warn.
EXPIRY_WARNING_DAYS = 7
_MAX_QTY = Decimal("99999999999.999")


class StockLotSerializer(serializers.ModelSerializer[StockLot]):
    """Read a lot, or retire it and correct its dates. The quantity is a fact."""

    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    brand_name = serializers.SerializerMethodField()
    days_left = serializers.SerializerMethodField()

    class Meta:
        model = StockLot
        fields = [
            "id",
            "ingredient",
            "ingredient_name",
            "brand_name",
            "base_unit",
            "package",
            "qty_base",
            "received_on",
            "expires_on",
            "days_left",
            "active",
        ]
        read_only_fields = ["id", "ingredient", "package", "qty_base"]

    def get_brand_name(self, lot: StockLot) -> str | None:
        brand = lot.ingredient.brand
        return brand.name if brand else None

    def get_days_left(self, lot: StockLot) -> int:
        """Negative once expired. Counted from the business day, not the calendar."""
        return (lot.expires_on - business_date_for(timezone.now())).days

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        received = attrs.get("received_on", getattr(self.instance, "received_on", None))
        expires = attrs.get("expires_on", getattr(self.instance, "expires_on", None))
        if received and expires and expires < received:
            raise serializers.ValidationError(
                {"expires_on": _("The expiry date cannot be before the date received.")}
            )
        return attrs


class StockLotCreateSerializer(StockLotSerializer):
    """A new lot: either so many packages, or a loose quantity with its unit."""

    ingredient: serializers.PrimaryKeyRelatedField[Ingredient] = serializers.PrimaryKeyRelatedField(
        queryset=Ingredient.objects.all()
    )
    package = serializers.PrimaryKeyRelatedField(
        queryset=PurchasePackage.objects.all(), required=False, allow_null=True
    )
    received_on = serializers.DateField(required=False)
    package_count = serializers.IntegerField(
        min_value=1, max_value=1_000_000, write_only=True, required=False
    )
    qty = serializers.DecimalField(max_digits=14, decimal_places=3, write_only=True, required=False)
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES, write_only=True, required=False)

    class Meta(StockLotSerializer.Meta):
        fields = [*StockLotSerializer.Meta.fields, "package_count", "qty", "unit"]
        read_only_fields = ["id", "qty_base"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        attrs.setdefault("received_on", business_date_for(timezone.now()))
        attrs = super().validate(attrs)
        attrs["qty_base"] = self._quantity(attrs)
        if not Decimal(0) < attrs["qty_base"] <= _MAX_QTY:
            raise serializers.ValidationError({"qty": _("This quantity is out of range.")})
        return attrs

    def _quantity(self, attrs: dict[str, Any]) -> Decimal:
        ingredient: Ingredient = attrs["ingredient"]
        package: PurchasePackage | None = attrs.get("package")
        count = attrs.pop("package_count", None)
        qty = attrs.pop("qty", None)
        unit = attrs.pop("unit", None)

        if package is not None:
            if package.ingredient_id != ingredient.pk:
                raise serializers.ValidationError(
                    {"package": _("That package belongs to another ingredient.")}
                )
            if count is None:
                raise serializers.ValidationError({"package_count": _("How many packages?")})
            return Decimal(package.qty_in_base * count)

        if qty is None or unit is None:
            raise serializers.ValidationError({"qty": _("Give a quantity and its unit.")})
        try:
            return to_base(
                qty,
                EntryUnit(unit),
                ingredient.base_unit_enum,
                density_g_per_ml=ingredient.density_g_per_ml,
            )
        except UnitConversionError as exc:
            raise serializers.ValidationError({"unit": str(exc)}) from exc
