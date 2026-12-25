"""Stock serializers. A quantity arrives in a human unit and is converted once."""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

from django.utils import timezone
from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.accounts.models import User
from apps.catalog.models import Ingredient, PurchasePackage
from apps.core.business_date import business_date_for
from apps.core.units import ENTRY_UNIT_CHOICES, EntryUnit, UnitConversionError, to_base
from apps.inventory import services
from apps.inventory.models import (
    Receipt,
    ReceiptLine,
    StockCount,
    StockCountLine,
    StockLot,
    StockMovement,
    WasteLog,
)

#: How many days before expiry a lot starts to warn.
EXPIRY_WARNING_DAYS = 7
_MAX_QTY = Decimal("99999999999.999")


_COST_FIELD = serializers.DecimalField(max_digits=16, decimal_places=6, allow_null=True)
_MONEY_OR_NULL = serializers.DecimalField(max_digits=14, decimal_places=2, allow_null=True)


def _visible_cost(serializer: serializers.BaseSerializer[Any], cost: Decimal | None) -> str | None:
    """Cost is its own permission (ADR-0007): null for anyone without it."""
    request = serializer.context.get("request")
    if cost is None or request is None or not request.user.has_perm("inventory.view_cost"):
        return None
    return f"{cost:.6f}"


def quantity_in_base(
    ingredient: Ingredient,
    package: PurchasePackage | None,
    package_count: int | None,
    qty: Decimal | None,
    unit: str | None,
    *,
    allow_zero: bool = False,
) -> Decimal:
    """So many packages, or a quantity with its unit, as the ingredient's base unit."""
    if package is not None:
        if package.ingredient_id != ingredient.pk:
            raise serializers.ValidationError(
                {"package": _("That package belongs to another ingredient.")}
            )
        if package_count is None:
            raise serializers.ValidationError({"package_count": _("How many packages?")})
        amount = Decimal(package.qty_in_base * package_count)
    else:
        if qty is None or unit is None:
            raise serializers.ValidationError({"qty": _("Give a quantity and its unit.")})
        try:
            amount = to_base(
                qty,
                EntryUnit(unit),
                ingredient.base_unit_enum,
                density_g_per_ml=ingredient.density_g_per_ml,
            )
        except UnitConversionError as exc:
            raise serializers.ValidationError({"unit": str(exc)}) from exc
    if not (0 < amount <= _MAX_QTY or (allow_zero and amount == 0)):
        raise serializers.ValidationError({"qty": _("This quantity is out of range.")})
    return amount


def _not_in_future(moment: dt.datetime) -> None:
    # A few minutes of slack for a tablet whose clock runs ahead.
    if moment > timezone.now() + dt.timedelta(minutes=5):
        raise serializers.ValidationError(_("This cannot be in the future."))


def _actor_name(actor: User | None) -> str | None:
    return (actor.full_name or actor.username) if actor else None


def _active(value: Any) -> None:
    if value is not None and not value.active:
        raise serializers.ValidationError(_("This record is inactive. Choose an active one."))


def _holds_stock(ingredient: Ingredient) -> None:
    """Tracked, and either active or with stock left to deal with."""
    if not services.tracked_stock().filter(pk=ingredient.pk).exists():
        raise serializers.ValidationError(_("This ingredient does not hold stock."))


class StockLotSerializer(serializers.ModelSerializer[StockLot]):
    """Read a lot or correct its dates. What arrived is a fact."""

    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    brand_name = serializers.SerializerMethodField()
    days_left = serializers.SerializerMethodField()
    remaining = serializers.DecimalField(max_digits=18, decimal_places=3, read_only=True)
    unit_cost_base = serializers.SerializerMethodField()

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
            "remaining",
            "unit_cost_base",
            "received_on",
            "expires_on",
            "days_left",
        ]
        read_only_fields = ["id", "ingredient", "package", "qty_base"]

    def get_brand_name(self, lot: StockLot) -> str | None:
        brand = lot.ingredient.brand
        return brand.name if brand else None

    @extend_schema_field(_COST_FIELD)
    def get_unit_cost_base(self, lot: StockLot) -> str | None:
        return _visible_cost(self, lot.unit_cost_base)

    def get_days_left(self, lot: StockLot) -> int:
        """Negative once expired. Counted from the business day, not the calendar."""
        return (lot.expires_on - business_date_for(timezone.now())).days

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        received = attrs.get("received_on", getattr(self.instance, "received_on", None))
        expires = attrs.get("expires_on", getattr(self.instance, "expires_on", None))
        # The calendar day, not the business day: before the cutover the device is a day ahead.
        if attrs.get("received_on") and attrs["received_on"] > timezone.localdate():
            raise serializers.ValidationError({"received_on": _("This cannot be in the future.")})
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

    def validate_ingredient(self, ingredient: Ingredient) -> Ingredient:
        _active(ingredient)
        if not ingredient.is_tracked:
            raise serializers.ValidationError(_("This ingredient does not hold stock."))
        return ingredient

    def validate_package(self, package: PurchasePackage | None) -> PurchasePackage | None:
        _active(package)
        return package

    def create(self, validated_data: dict[str, Any]) -> StockLot:
        return services.receive_lot(actor=self.context["request"].user, **validated_data)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        attrs.setdefault("received_on", business_date_for(timezone.now()))
        attrs = super().validate(attrs)
        attrs["qty_base"] = self._quantity(attrs)
        return attrs

    def _quantity(self, attrs: dict[str, Any]) -> Decimal:
        return quantity_in_base(
            attrs["ingredient"],
            attrs.get("package"),
            attrs.pop("package_count", None),
            attrs.pop("qty", None),
            attrs.pop("unit", None),
        )


class StockMovementSerializer(serializers.ModelSerializer[StockMovement]):
    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    unit_cost_base = serializers.SerializerMethodField()
    actor_name = serializers.SerializerMethodField()
    reversed_by = serializers.SerializerMethodField()
    # The API field is `source`, which is also an attribute DRF's Field declares.
    source = serializers.SerializerMethodField(  # type: ignore[assignment]
        help_text=_("The document that wrote this, which is where it is corrected.")
    )

    class Meta:
        model = StockMovement
        fields = [
            "id",
            "ingredient",
            "ingredient_name",
            "base_unit",
            "lot",
            "delta_base",
            "movement_type",
            "unit_cost_base",
            "business_date",
            "occurred_at",
            "actor_name",
            "note",
            "reverses",
            "reversed_by",
            "source",
        ]
        read_only_fields = fields

    @extend_schema_field(_COST_FIELD)
    def get_unit_cost_base(self, movement: StockMovement) -> str | None:
        return _visible_cost(self, movement.unit_cost_base)

    def get_actor_name(self, movement: StockMovement) -> str | None:
        return _actor_name(movement.actor)

    @extend_schema_field(
        serializers.ChoiceField(choices=["receipt", "waste", "count"], allow_null=True)
    )
    def get_source(self, movement: StockMovement) -> str | None:
        if movement.receipt_line_id:
            return "receipt"
        if movement.waste_log_id:
            return "waste"
        return "count" if movement.count_line_id else None

    def get_reversed_by(self, movement: StockMovement) -> int | None:
        reversal = getattr(movement, "reversal", None)
        return reversal.pk if reversal else None


class ReversalSerializer(serializers.Serializer[StockMovement]):
    note = serializers.CharField(max_length=200)


class StockSerializer(serializers.ModelSerializer[Ingredient]):
    """What is on hand, against the ingredient's minimum and par."""

    ingredient_name = serializers.CharField(source="name_es", read_only=True)
    brand_name = serializers.SerializerMethodField()
    on_hand = serializers.DecimalField(max_digits=18, decimal_places=3, read_only=True)
    status = serializers.SerializerMethodField()

    class Meta:
        model = Ingredient
        fields = [
            "id",
            "ingredient_name",
            "brand_name",
            "category",
            "base_unit",
            "on_hand",
            "min_on_hand_base",
            "par_qty_base",
            "status",
        ]
        read_only_fields = fields

    def get_brand_name(self, ingredient: Ingredient) -> str | None:
        return ingredient.brand.name if ingredient.brand else None

    @extend_schema_field(serializers.ChoiceField(choices=["out", "low", "below_par", "ok"]))
    def get_status(self, ingredient: Ingredient) -> str:
        return services.stock_status(
            ingredient.on_hand,  # type: ignore[attr-defined]
            minimum=ingredient.min_on_hand_base,
            par=ingredient.par_qty_base,
        )


class StockSummarySerializer(serializers.Serializer[Any]):
    """How many tracked ingredients are in each state."""

    out = serializers.IntegerField()
    low = serializers.IntegerField()
    below_par = serializers.IntegerField()
    ok = serializers.IntegerField()


# ── receipts ──────────────────────────────────────────────────────────────

#: Larger than this does not fit the unit cost column.
_MAX_UNIT_COST = Decimal("9999999999")
#: A printed total may differ from the sum of its lines by a rounding cent.
_TOTAL_TOLERANCE = Decimal("0.01")


def _money(**kwargs: Any) -> serializers.DecimalField:
    """Nullable so it can be withheld from someone without ``view_cost``."""
    kwargs.setdefault("max_digits", 14)
    return serializers.DecimalField(
        decimal_places=2, min_value=Decimal(0), allow_null=True, **kwargs
    )


def _sees_cost(serializer: serializers.BaseSerializer[Any]) -> bool:
    request = serializer.context.get("request")
    return request is not None and request.user.has_perm("inventory.view_cost")


class DamagedSerializer(serializers.Serializer[Any]):
    """The part of a bought line that arrived unusable."""

    qty = serializers.DecimalField(max_digits=14, decimal_places=3)
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES)
    reason = serializers.ChoiceField(choices=WasteLog.Reason.choices)
    note = serializers.CharField(max_length=200, required=False, allow_blank=True)


class ReceiptLineSerializer(serializers.ModelSerializer[ReceiptLine]):
    ingredient: serializers.PrimaryKeyRelatedField[Ingredient] = serializers.PrimaryKeyRelatedField(
        queryset=Ingredient.objects.all(), validators=[_active]
    )
    package = serializers.PrimaryKeyRelatedField(
        queryset=PurchasePackage.objects.all(),
        required=False,
        allow_null=True,
        validators=[_active],
    )
    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    package_count = serializers.IntegerField(
        min_value=1, max_value=1_000_000, write_only=True, required=False
    )
    qty = serializers.DecimalField(max_digits=14, decimal_places=3, write_only=True, required=False)
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES, write_only=True, required=False)
    line_total = _money(max_digits=12)
    damaged = DamagedSerializer(write_only=True, required=False)

    class Meta:
        model = ReceiptLine
        fields = [
            "id",
            "ingredient",
            "ingredient_name",
            "base_unit",
            "package",
            "package_count",
            "qty",
            "unit",
            "qty_base",
            "line_total",
            "expires_on",
            "lot",
            "damaged",
        ]
        read_only_fields = ["id", "qty_base", "lot"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        ingredient: Ingredient = attrs["ingredient"]
        # `package_count` stays: the service prices one package with it.
        attrs["qty_base"] = quantity_in_base(
            ingredient,
            attrs.get("package"),
            attrs.get("package_count"),
            attrs.pop("qty", None),
            attrs.pop("unit", None),
        )
        if attrs.get("line_total") is None:
            raise serializers.ValidationError({"line_total": _("This field is required.")})
        if attrs["line_total"] / attrs["qty_base"] > _MAX_UNIT_COST:
            raise serializers.ValidationError({"line_total": _("This price is out of range.")})
        if ingredient.is_tracked and attrs.get("expires_on") is None:
            raise serializers.ValidationError({"expires_on": _("This field is required.")})
        if damaged := attrs.get("damaged"):
            attrs["damaged"] = self._damaged(ingredient, attrs["qty_base"], damaged)
        return attrs

    def _damaged(
        self, ingredient: Ingredient, bought: Decimal, damaged: dict[str, Any]
    ) -> dict[str, Any]:
        if not self.context["request"].user.has_perm("inventory.register_waste"):
            raise PermissionDenied
        if not ingredient.is_tracked:
            raise serializers.ValidationError({"damaged": _("This item holds no stock.")})
        qty_base = quantity_in_base(ingredient, None, None, damaged.pop("qty"), damaged.pop("unit"))
        if qty_base > bought:
            raise serializers.ValidationError({"damaged": _("More damaged than was bought.")})
        return damaged | {"qty_base": qty_base}

    def to_representation(self, instance: ReceiptLine) -> dict[str, Any]:
        data = super().to_representation(instance)
        if not _sees_cost(self):
            data["line_total"] = None
        return data


class ReceiptSerializer(serializers.ModelSerializer[Receipt]):
    lines = ReceiptLineSerializer(many=True, allow_empty=False)
    occurred_at = serializers.DateTimeField(required=False, validators=[_not_in_future])
    total = _money()
    tax_total = _money(required=False)
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = Receipt
        fields = [
            "id",
            "supplier_name",
            "folio",
            "occurred_at",
            "business_date",
            "tax_total",
            "total",
            "note",
            "actor_name",
            "voided_at",
            "lines",
        ]
        read_only_fields = ["id", "business_date", "voided_at"]

    def get_actor_name(self, receipt: Receipt) -> str | None:
        return _actor_name(receipt.actor)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        attrs.setdefault("occurred_at", timezone.now())
        attrs["tax_total"] = attrs.get("tax_total") or Decimal(0)
        if attrs.get("total") is None:
            raise serializers.ValidationError({"total": _("This field is required.")})
        summed = sum((line["line_total"] for line in attrs["lines"]), attrs["tax_total"])
        if abs(summed - attrs["total"]) > _TOTAL_TOLERANCE:
            raise serializers.ValidationError(
                {"total": _("The lines and tax add up to %(sum)s.") % {"sum": f"{summed:.2f}"}}
            )
        received = business_date_for(attrs["occurred_at"])
        if any(line.get("expires_on") and line["expires_on"] < received for line in attrs["lines"]):
            raise serializers.ValidationError(
                {"lines": _("The expiry date cannot be before the date received.")}
            )
        self._refuse_twin(attrs)
        return attrs

    def _refuse_twin(self, attrs: dict[str, Any]) -> None:
        folio = attrs.get("folio")
        if (
            folio
            and Receipt.objects.filter(
                supplier_name__iexact=attrs["supplier_name"],
                folio__iexact=folio,
                voided_at__isnull=True,
            ).exists()
        ):
            raise serializers.ValidationError(
                {"folio": _("This folio from this supplier is already recorded.")}
            )

    def create(self, validated_data: dict[str, Any]) -> Receipt:
        return services.post_receipt(actor=self.context["request"].user, **validated_data)

    def to_representation(self, instance: Receipt) -> dict[str, Any]:
        data = super().to_representation(instance)
        if not _sees_cost(self):
            data["total"] = data["tax_total"] = None
        return data


# ── waste ─────────────────────────────────────────────────────────────────


class WasteSerializer(serializers.ModelSerializer[WasteLog]):
    ingredient: serializers.PrimaryKeyRelatedField[Ingredient] = serializers.PrimaryKeyRelatedField(
        queryset=Ingredient.objects.all(), validators=[_holds_stock]
    )
    lot = serializers.PrimaryKeyRelatedField(
        queryset=StockLot.objects.all(), required=False, allow_null=True
    )
    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    qty = serializers.DecimalField(max_digits=14, decimal_places=3, write_only=True)
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES, write_only=True)
    occurred_at = serializers.DateTimeField(required=False, validators=[_not_in_future])
    actor_name = serializers.SerializerMethodField()
    voided_by_name = serializers.SerializerMethodField()
    cost = serializers.SerializerMethodField()

    class Meta:
        model = WasteLog
        fields = [
            "id",
            "ingredient",
            "ingredient_name",
            "base_unit",
            "lot",
            "qty",
            "unit",
            "qty_base",
            "reason",
            "note",
            "occurred_at",
            "business_date",
            "actor_name",
            "voided_at",
            "void_reason",
            "voided_by_name",
            "cost",
        ]
        read_only_fields = ["id", "qty_base", "business_date", "voided_at", "void_reason"]

    @extend_schema_field(_MONEY_OR_NULL)
    def get_cost(self, log: WasteLog) -> str | None:
        """What the thrown-away stock was bought for; unknown for unpriced stock."""
        cost = services.waste_cost(StockMovement.objects.filter(waste_log=log))
        return None if cost is None or not _sees_cost(self) else f"{cost:.2f}"

    def get_voided_by_name(self, log: WasteLog) -> str | None:
        return _actor_name(log.voided_by)

    def get_actor_name(self, log: WasteLog) -> str | None:
        return _actor_name(log.actor)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        ingredient: Ingredient = attrs["ingredient"]
        lot: StockLot | None = attrs.get("lot")
        if lot and lot.ingredient_id != ingredient.pk:
            raise serializers.ValidationError({"lot": _("That lot is of another ingredient.")})
        attrs.setdefault("occurred_at", timezone.now())
        attrs["qty_base"] = quantity_in_base(
            ingredient, None, None, attrs.pop("qty"), attrs.pop("unit")
        )
        return attrs

    def create(self, validated_data: dict[str, Any]) -> WasteLog:
        return services.record_waste(actor=self.context["request"].user, **validated_data)


class WasteByReasonSerializer(serializers.Serializer[Any]):
    reason = serializers.ChoiceField(choices=WasteLog.Reason.choices)
    cost = serializers.DecimalField(max_digits=14, decimal_places=2)


class WasteSummarySerializer(serializers.Serializer[Any]):
    days = serializers.IntegerField()
    total = serializers.DecimalField(max_digits=14, decimal_places=2)
    by_reason = WasteByReasonSerializer(many=True)


# ── counts ────────────────────────────────────────────────────────────────


class CountLineSerializer(serializers.ModelSerializer[StockCountLine]):
    ingredient: serializers.PrimaryKeyRelatedField[Ingredient] = serializers.PrimaryKeyRelatedField(
        queryset=Ingredient.objects.all(), validators=[_holds_stock]
    )
    ingredient_name = serializers.CharField(source="ingredient.name_es", read_only=True)
    base_unit = serializers.CharField(source="ingredient.base_unit", read_only=True)
    qty = serializers.DecimalField(
        max_digits=14,
        decimal_places=3,
        min_value=Decimal(0),
        write_only=True,
        required=False,
        allow_null=True,
        help_text=_("Leave out for not counted. Zero means there is none."),
    )
    unit = serializers.ChoiceField(choices=ENTRY_UNIT_CHOICES, write_only=True, required=False)

    class Meta:
        model = StockCountLine
        fields = [
            "id",
            "ingredient",
            "ingredient_name",
            "base_unit",
            "qty",
            "unit",
            "counted_qty_base",
            "theoretical_qty_base",
            "variance_base",
        ]
        read_only_fields = ["id", "counted_qty_base", "theoretical_qty_base", "variance_base"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        qty = attrs.pop("qty", None)
        unit = attrs.pop("unit", None)
        ingredient: Ingredient | None = attrs.get("ingredient")
        if ingredient is None:  # a PATCH makes every field optional
            raise serializers.ValidationError({"ingredient": _("This field is required.")})
        if qty is not None:
            attrs["counted_qty_base"] = quantity_in_base(
                ingredient, None, None, qty, unit, allow_zero=True
            )
        return attrs

    def to_representation(self, instance: StockCountLine) -> dict[str, Any]:
        data = super().to_representation(instance)
        # Whoever is counting should not see the figure they are expected to find.
        if instance.count.state == StockCount.State.DRAFT:
            data["theoretical_qty_base"] = None
        return data


class StockCountSerializer(serializers.ModelSerializer[StockCount]):
    lines = CountLineSerializer(many=True, required=False)

    class Meta:
        model = StockCount
        fields = ["id", "name", "state", "business_date", "submitted_at", "approved_at", "lines"]
        read_only_fields = ["id", "state", "business_date", "submitted_at", "approved_at"]

    def validate_lines(self, lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
        ids = [line["ingredient"].pk for line in lines]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError(_("An ingredient appears twice."))
        return lines

    def create(self, validated_data: dict[str, Any]) -> StockCount:
        return services.create_count(
            name=validated_data["name"], lines=validated_data.get("lines", [])
        )

    def update(self, instance: StockCount, validated_data: dict[str, Any]) -> StockCount:
        return services.update_count(instance, **validated_data)


class NoBodySerializer(serializers.Serializer[StockCount]):
    """For actions that take nothing but their address."""
