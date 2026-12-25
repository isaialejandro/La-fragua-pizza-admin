"""Sales serializers.

Cost travels only through the costing serializers. The menu and order serializers
have no cost field to get wrong (docs/specs/product-costing.md §7).
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.utils.translation import gettext as _
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from apps.catalog.models import Ingredient
from apps.core.business_date import current_business_date
from apps.core.units import ENTRY_UNIT_CHOICES, EntryUnit, UnitConversionError, to_base
from apps.sales import services
from apps.sales.models import (
    CostLine,
    ExpenseType,
    MenuCategory,
    MenuOption,
    Order,
    OrderLine,
    OrderVoid,
    ParameterValue,
    SaleProduct,
)

MAX_DISCOUNT_PERCENT = 30
_MAX_LINES = 100
_MAX_COST_LINES = 50
_MAX_QTY = Decimal("99999999.999")

#: Lowest and highest a parameter may be. Outside them is a typing mistake.
_RANGES: dict[str, tuple[Decimal, Decimal]] = {
    key: (Decimal(low), Decimal(high))
    for key, low, high in (
        ("iva_percent", "0", "100"),
        ("daily_wage", "0.01", "100000"),
        ("weekly_hours", "1", "168"),
        ("integration_factor", "1", "3"),
        ("burden_percent", "0", "200"),
        ("kwh_price", "0", "1000"),
        ("water_price_m3", "0", "100000"),
        ("markup_percent", "0", "2000"),
        ("rounding_step", "0.01", "100"),
    )
}


def _unique_name(model: type[ExpenseType | SaleProduct], name: str, instance: Any) -> str:
    others = model.objects.filter(name__iexact=name)
    if instance is not None:
        others = others.exclude(pk=instance.pk)
    if others.exists():
        raise serializers.ValidationError(_("This name is already in use."))
    return name


class ExpenseTypeSerializer(serializers.ModelSerializer[ExpenseType]):
    class Meta:
        model = ExpenseType
        fields = ["id", "name", "active"]

    def validate_name(self, value: str) -> str:
        return _unique_name(ExpenseType, value, self.instance)


class MenuOptionSerializer(serializers.ModelSerializer[MenuOption]):
    """Management view, cost included. The till reads :class:`MenuChoiceSerializer`."""

    class Meta:
        model = MenuOption
        fields = ["id", "category", "kind", "name", "price", "cost", "active"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        whole = {
            field: attrs.get(field, getattr(self.instance, field, None))
            for field in ("category", "kind", "name")
        }
        same = MenuOption.objects.filter(
            category=whole["category"], kind=whole["kind"], name__iexact=whole["name"]
        )
        if self.instance is not None:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError({"name": _("This name is already in use.")})
        return attrs


class ExpenseShareSerializer(serializers.Serializer[Any]):
    description = serializers.CharField()
    amount = serializers.DecimalField(max_digits=16, decimal_places=4)


class BreakdownSerializer(serializers.Serializer[Any]):
    """Per unit sold, in pesos."""

    base = serializers.DecimalField(max_digits=16, decimal_places=4)
    labor = serializers.DecimalField(max_digits=16, decimal_places=4)
    electricity = serializers.DecimalField(max_digits=16, decimal_places=4)
    water = serializers.DecimalField(max_digits=16, decimal_places=4)
    expenses = ExpenseShareSerializer(many=True)
    additional = serializers.DecimalField(max_digits=16, decimal_places=4)
    cost = serializers.DecimalField(max_digits=16, decimal_places=4)
    margin = serializers.DecimalField(max_digits=16, decimal_places=4)
    net = serializers.DecimalField(max_digits=16, decimal_places=2)
    iva = serializers.DecimalField(max_digits=16, decimal_places=2)
    price = serializers.DecimalField(max_digits=16, decimal_places=2)
    iva_percent = serializers.DecimalField(max_digits=5, decimal_places=2)


class CostLineSerializer(serializers.ModelSerializer[CostLine]):
    """Typed pesos, or an ingredient and how much of it (``qty`` with its unit)."""

    qty = serializers.DecimalField(
        max_digits=14,
        decimal_places=3,
        min_value=Decimal("0.001"),
        write_only=True,
        required=False,
        allow_null=True,
    )
    entry_unit = serializers.ChoiceField(
        choices=ENTRY_UNIT_CHOICES, write_only=True, required=False, allow_null=True
    )
    amount = serializers.DecimalField(
        max_digits=12, decimal_places=4, min_value=Decimal(0), required=False, allow_null=True
    )
    qty_base = serializers.DecimalField(max_digits=14, decimal_places=3, read_only=True)
    name = serializers.CharField(source="label", read_only=True)
    base_unit = serializers.CharField(
        source="ingredient.base_unit", read_only=True, allow_null=True, default=None
    )
    line_total = serializers.SerializerMethodField()

    class Meta:
        model = CostLine
        fields = [
            "id",
            "kind",
            "basis",
            "description",
            "expense_type",
            "ingredient",
            "amount",
            "qty",
            "entry_unit",
            "qty_base",
            "base_unit",
            "name",
            "line_total",
        ]

    @extend_schema_field(serializers.DecimalField(max_digits=16, decimal_places=4))
    def get_line_total(self, line: CostLine) -> str:
        return f"{services.line_amount(line):.4f}"

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        # A partial update of the product makes nested fields optional; a line is whole.
        kind, basis = attrs.get("kind"), attrs.get("basis")
        if not kind or not basis:
            raise serializers.ValidationError(_("Each cost needs its kind and basis."))
        expense_type = attrs.get("expense_type")
        if kind == CostLine.Kind.EXPENSE and expense_type is None:
            raise serializers.ValidationError({"expense_type": _("Choose the expense type.")})
        ingredient: Ingredient | None = attrs.get("ingredient")
        qty, unit = attrs.pop("qty", None), attrs.pop("entry_unit", None)
        fixed = {
            "kind": kind,
            "basis": basis,
            "description": attrs.get("description", "").strip(),
            "expense_type": expense_type if kind == CostLine.Kind.EXPENSE else None,
        }
        if ingredient is None:
            if attrs.get("amount") is None:
                raise serializers.ValidationError({"amount": _("Give the amount.")})
            if kind == CostLine.Kind.BASE and not fixed["description"]:
                raise serializers.ValidationError({"description": _("Describe this cost.")})
            return {**fixed, "amount": attrs["amount"], "ingredient": None, "qty_base": None}
        if qty is None or unit is None:
            raise serializers.ValidationError({"qty": _("Give a quantity and its unit.")})
        try:
            qty_base = to_base(
                qty,
                EntryUnit(unit),
                ingredient.base_unit_enum,
                density_g_per_ml=ingredient.density_g_per_ml,
            )
        except UnitConversionError as exc:
            raise serializers.ValidationError({"entry_unit": str(exc)}) from exc
        if not 0 < qty_base <= _MAX_QTY:
            raise serializers.ValidationError({"qty": _("This quantity is out of range.")})
        return {**fixed, "amount": None, "ingredient": ingredient, "qty_base": qty_base}


class SaleProductSerializer(serializers.ModelSerializer[SaleProduct]):
    cost_lines = CostLineSerializer(  # type: ignore[call-arg]
        many=True, required=False, max_length=_MAX_COST_LINES
    )
    price = serializers.DecimalField(
        max_digits=8, decimal_places=2, read_only=True, allow_null=True
    )
    computed = serializers.SerializerMethodField()

    class Meta:
        model = SaleProduct
        fields = [
            "id",
            "name",
            "category",
            "available",
            "active",
            "batch_yield",
            "labor_minutes",
            "kwh",
            "water_litres",
            "markup_percent",
            "cost_lines",
            "price",
            "computed",
        ]

    @extend_schema_field(BreakdownSerializer(allow_null=True))
    def get_computed(self, product: SaleProduct) -> dict[str, object] | None:
        """What the product would sell for today. Null until every parameter is set."""
        if "params" not in self.context:
            self.context["params"] = services.in_force()
        params = self.context["params"]
        if params is None:
            return None
        return services.computed(services.profile_of(product, product.cost_lines.all()), params)

    def validate_name(self, value: str) -> str:
        return _unique_name(SaleProduct, value, self.instance)

    def validate_cost_lines(self, lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """A retired ingredient or type stays where it is, and goes nowhere new."""
        kept = self.instance.cost_lines.all() if isinstance(self.instance, SaleProduct) else []
        ingredients = {line.ingredient_id for line in kept}
        types = {line.expense_type_id for line in kept}
        for line in lines:
            ingredient, expense_type = line["ingredient"], line["expense_type"]
            if ingredient and not ingredient.active and ingredient.pk not in ingredients:
                raise serializers.ValidationError(_("That ingredient is inactive."))
            if expense_type and not expense_type.active and expense_type.pk not in types:
                raise serializers.ValidationError(_("That expense type is inactive."))
        return lines

    def create(self, validated_data: dict[str, Any]) -> SaleProduct:
        return self._save(SaleProduct(), validated_data)

    def update(self, instance: SaleProduct, validated_data: dict[str, Any]) -> SaleProduct:
        return self._save(instance, validated_data)

    @staticmethod
    def _save(product: SaleProduct, data: dict[str, Any]) -> SaleProduct:
        rows = data.pop("cost_lines", None)
        lines = None if rows is None else [CostLine(**row) for row in rows]
        return services.save_product(product, data, lines)


class PreviewSerializer(SaleProductSerializer):
    """A product being typed: nothing is required and nothing is stored."""

    name = serializers.CharField(required=False, allow_blank=True)
    category = serializers.ChoiceField(choices=MenuCategory.choices, required=False)

    def validate_name(self, value: str) -> str:
        return value

    def validate_cost_lines(self, lines: list[dict[str, Any]]) -> list[dict[str, Any]]:
        # A preview does not know which retired records the product already holds.
        return lines


class PreviewResultSerializer(serializers.Serializer[Any]):
    computed = BreakdownSerializer(allow_null=True)


class PublishSerializer(serializers.Serializer[Any]):
    price = serializers.DecimalField(
        max_digits=8, decimal_places=2, help_text="The computed price the person is looking at."
    )


class ParameterSerializer(serializers.Serializer[Any]):
    """A parameter as it stands today: the default, the owner's value and which wins."""

    key = serializers.ChoiceField(choices=ParameterValue.Key.choices)
    default = serializers.DecimalField(max_digits=12, decimal_places=4, allow_null=True)
    custom = serializers.DecimalField(max_digits=12, decimal_places=4, allow_null=True)
    value = serializers.DecimalField(max_digits=12, decimal_places=4, allow_null=True)
    source = serializers.ChoiceField(  # type: ignore[assignment]
        choices=ParameterValue.Source.choices, allow_null=True
    )
    note = serializers.CharField(allow_blank=True)


class ParameterValueSerializer(serializers.ModelSerializer[ParameterValue]):
    effective_from = serializers.DateField(required=False)

    class Meta:
        model = ParameterValue
        fields = ["id", "key", "source", "value", "effective_from", "note", "created_at"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        today = current_business_date()
        day = attrs.setdefault("effective_from", today)
        if day < today:
            raise serializers.ValidationError(
                {"effective_from": _("A value cannot start in the past.")}
            )
        value = attrs.get("value")
        if value is None:
            if attrs["source"] == ParameterValue.Source.DEFAULT:
                raise serializers.ValidationError({"value": _("A default needs a value.")})
            return {**attrs, "value": None}
        low, high = _RANGES[attrs["key"]]
        if not low <= value <= high:
            raise serializers.ValidationError(
                {"value": _("Use a value from %(low)s to %(high)s.") % {"low": low, "high": high}}
            )
        return attrs


class MenuProductSerializer(serializers.ModelSerializer[SaleProduct]):
    price = serializers.DecimalField(max_digits=8, decimal_places=2, read_only=True)

    class Meta:
        model = SaleProduct
        fields = ["id", "name", "category", "price", "available"]


class MenuChoiceSerializer(serializers.ModelSerializer[MenuOption]):
    class Meta:
        model = MenuOption
        fields = ["id", "category", "kind", "name", "price"]


class MenuSerializer(serializers.Serializer[Any]):
    iva_percent = serializers.DecimalField(max_digits=5, decimal_places=2)
    products = MenuProductSerializer(many=True)
    options = MenuChoiceSerializer(many=True)


class OrderedOptionSerializer(serializers.Serializer[Any]):
    name = serializers.CharField()
    price = serializers.DecimalField(max_digits=8, decimal_places=2)


class OrderLineSerializer(serializers.ModelSerializer[OrderLine]):
    options = OrderedOptionSerializer(many=True, read_only=True)

    class Meta:
        model = OrderLine
        fields = ["id", "name", "options", "note", "unit_price", "quantity"]
        read_only_fields = fields


class OrderVoidSerializer(serializers.ModelSerializer[OrderVoid]):
    voided_at = serializers.DateTimeField(source="occurred_at", read_only=True)
    voided_by_name = serializers.SerializerMethodField()

    class Meta:
        model = OrderVoid
        fields = ["reason", "business_date", "voided_at", "voided_by_name"]
        read_only_fields = fields

    def get_voided_by_name(self, void: OrderVoid) -> str:
        return void.actor.full_name or void.actor.username


class VoidRequestSerializer(serializers.Serializer[Any]):
    note = serializers.CharField(max_length=200, help_text="Why the order is voided.")


class OrderSerializer(serializers.ModelSerializer[Order]):
    lines = OrderLineSerializer(many=True, read_only=True)
    void = OrderVoidSerializer(read_only=True, allow_null=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "folio",
            "business_date",
            "occurred_at",
            "order_type",
            "table",
            "customer_name",
            "address",
            "kitchen_note",
            "payment_method",
            "iva_percent",
            "discount_percent",
            "tip_percent",
            "subtotal",
            "discount",
            "tax",
            "tip",
            "total",
            "lines",
            "void",
        ]
        read_only_fields = fields


class NewOrderLineSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField(help_text="Minted by the client.")
    product = serializers.PrimaryKeyRelatedField(queryset=SaleProduct.objects.none())
    options = serializers.PrimaryKeyRelatedField(
        queryset=MenuOption.objects.filter(active=True), many=True, required=False
    )
    quantity = serializers.IntegerField(min_value=1, max_value=99)
    note = serializers.CharField(max_length=200, required=False, allow_blank=True)

    def get_fields(self) -> dict[str, serializers.Field[Any, Any, Any, Any]]:
        fields = super().get_fields()
        # Built per request: it carries the published price with the product.
        sellable = services.on_menu().filter(available=True)
        return {**fields, "product": serializers.PrimaryKeyRelatedField(queryset=sellable)}

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        options: list[MenuOption] = attrs.get("options", [])
        category = attrs["product"].category
        if (
            len({option.pk for option in options}) != len(options)
            or any(option.category != category for option in options)
            or sum(option.kind == MenuOption.Kind.SIZE for option in options) > 1
        ):
            raise serializers.ValidationError(
                {"options": _("Those options do not go with this product.")}
            )
        return attrs


class OrderCreateSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField(help_text="Minted by the client.")
    device_id = serializers.UUIDField(help_text="Minted once by each device and kept there.")
    order_type = serializers.ChoiceField(choices=Order.Type.choices)
    table = serializers.CharField(max_length=10, required=False, allow_blank=True)
    customer_name = serializers.CharField(max_length=100, required=False, allow_blank=True)
    address = serializers.CharField(max_length=300, required=False, allow_blank=True)
    kitchen_note = serializers.CharField(max_length=300, required=False, allow_blank=True)
    payment_method = serializers.ChoiceField(choices=Order.Payment.choices)
    discount_percent = serializers.IntegerField(
        min_value=0, max_value=MAX_DISCOUNT_PERCENT, default=0
    )
    tip_percent = serializers.IntegerField(min_value=0, max_value=100, default=0)
    lines = NewOrderLineSerializer(  # type: ignore[call-arg]
        many=True, allow_empty=False, max_length=_MAX_LINES
    )
    expected_total = serializers.DecimalField(
        max_digits=12, decimal_places=2, help_text="The total the customer was told."
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["order_type"] == Order.Type.TABLE and not attrs.get("table"):
            raise serializers.ValidationError({"table": _("Choose a table.")})
        if attrs["order_type"] == Order.Type.DELIVERY and not attrs.get("address"):
            raise serializers.ValidationError({"address": _("Delivery needs an address.")})
        user = self.context["request"].user
        if attrs["discount_percent"] and not user.has_perm("sales.apply_discount"):
            raise PermissionDenied(_("You may not apply discounts."))
        return attrs

    def create(self, validated_data: dict[str, Any]) -> Order:
        lines = [
            services.NewLine(
                id=line["id"],
                product=line["product"],
                options=line.get("options", []),
                quantity=line["quantity"],
                note=line.get("note", ""),
            )
            for line in validated_data.pop("lines")
        ]
        expected = validated_data.pop("expected_total")
        return services.register_order(
            validated_data, lines, expected, self.context["request"].user
        )

    def to_representation(self, instance: Any) -> Any:
        return OrderSerializer(instance).data


class OrderCostLineSerializer(serializers.Serializer[Any]):
    name = serializers.CharField()
    quantity = serializers.IntegerField()
    unit_price = serializers.DecimalField(max_digits=10, decimal_places=2)
    breakdown = BreakdownSerializer(allow_null=True)


class OrderCostsSerializer(serializers.Serializer[Any]):
    """Frozen when the order was registered."""

    lines = OrderCostLineSerializer(many=True)
