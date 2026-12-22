"""Serializer tests, driven directly rather than through HTTP.

Two reasons this file exists alongside the API tests:

1. Some branches are unreachable through the API because DRF's own field
   validation fires first -- a missing `ingredient` is a required-field error
   long before the conversion code sees it. Calling the serializer with partial
   data is the only way to exercise them.
2. The base-unit immutability guard depends on a `stock_movements` relation
   that arrives in Slice 1. Stubbing it here proves the guard will fire when
   the ledger lands, instead of leaving the most important branch in the module
   dead until then.
"""

from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError

from apps.catalog.models import Ingredient, PurchasePackage
from apps.catalog.serializers import IngredientSerializer, PurchasePackageWriteSerializer

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


class _FakeMovements:
    """Stands in for the Slice 1 reverse relation."""

    def __init__(self, *, any_rows: bool) -> None:
        self._any_rows = any_rows

    def exists(self) -> bool:
        return self._any_rows


def _with_movements(ingredient: Ingredient, *, any_rows: bool) -> Ingredient:
    """Attach a stub ledger relation to an ingredient instance."""
    ingredient.stock_movements = _FakeMovements(any_rows=any_rows)  # type: ignore[attr-defined]
    return ingredient


class TestPurchasePackageUnitEntry:
    def test_converts_a_human_unit_to_base(self, flour: Ingredient) -> None:
        serializer = PurchasePackageWriteSerializer(
            data={"ingredient": flour.pk, "label": "Costal 25 kg", "qty": "25", "unit": "kg"}
        )

        assert serializer.is_valid(), serializer.errors
        assert serializer.validated_data["qty_in_base"] == Decimal("25000.000")

    def test_a_package_without_an_ingredient_is_refused_by_field_validation(self) -> None:
        """DRF rejects this before the conversion code runs.

        Worth pinning because it is *why* the `ingredient is None` guard inside
        validate() is marked unreachable: the field requirement gets there
        first. If `ingredient` ever stops being required, this test fails and
        that guard becomes live again.
        """
        serializer = PurchasePackageWriteSerializer(
            data={"label": "Huerfano", "qty": "25", "unit": "kg"}, partial=True
        )

        with pytest.raises(ValidationError) as exc:
            serializer.is_valid(raise_exception=True)

        # DRF's detail is a loosely typed union, so compare rendered text
        # rather than indexing into it.
        rendered = str(exc.value.detail)
        assert "ingredient" in rendered
        assert "required" in rendered

    def test_uses_the_instance_ingredient_on_a_partial_update(
        self, flour_sack: PurchasePackage
    ) -> None:
        serializer = PurchasePackageWriteSerializer(
            instance=flour_sack, data={"qty": "10", "unit": "kg"}, partial=True
        )

        assert serializer.is_valid(), serializer.errors
        assert serializer.validated_data["qty_in_base"] == Decimal("10000.000")

    def test_reports_an_impossible_conversion_against_the_unit_field(
        self, flour: Ingredient
    ) -> None:
        serializer = PurchasePackageWriteSerializer(
            data={"ingredient": flour.pk, "label": "Raro", "qty": "1", "unit": "l"}
        )

        assert serializer.is_valid() is False
        assert "unit" in serializer.errors

    def test_refuses_both_forms_at_once(self, flour: Ingredient) -> None:
        serializer = PurchasePackageWriteSerializer(
            data={
                "ingredient": flour.pk,
                "label": "Ambiguo",
                "qty": "25",
                "unit": "kg",
                "qty_in_base": "25000.000",
            }
        )

        assert serializer.is_valid() is False

    def test_refuses_neither_form(self, flour: Ingredient) -> None:
        serializer = PurchasePackageWriteSerializer(data={"ingredient": flour.pk, "label": "Vacio"})

        assert serializer.is_valid() is False

    def test_a_partial_update_may_leave_the_size_alone(self, flour_sack: PurchasePackage) -> None:
        """Editing only the price must not require re-sending the quantity.

        The either/or rule is about *which* form a size arrives in. A PATCH
        that says nothing about the size is not ambiguous -- it keeps the
        stored one -- and refusing it made every price edit impossible.
        """
        serializer = PurchasePackageWriteSerializer(
            instance=flour_sack, data={"last_price": "750.0000"}, partial=True
        )

        assert serializer.is_valid(), serializer.errors
        assert "qty_in_base" not in serializer.validated_data

    def test_a_partial_update_still_refuses_both_forms(self, flour_sack: PurchasePackage) -> None:
        serializer = PurchasePackageWriteSerializer(
            instance=flour_sack,
            data={"qty": "10", "unit": "kg", "qty_in_base": "10000.000"},
            partial=True,
        )

        assert serializer.is_valid() is False


class TestIngredientSerializer:
    def test_a_partial_update_without_a_base_unit_validates(self, flour: Ingredient) -> None:
        serializer = IngredientSerializer(
            instance=flour, data={"par_qty_base": "60000.000"}, partial=True
        )

        assert serializer.is_valid(), serializer.errors

    def test_dimension_is_exposed_read_only(self, flour: Ingredient) -> None:
        data: dict[str, Any] = IngredientSerializer(instance=flour).data

        assert data["dimension"] == "mass"

    def test_changing_the_base_unit_is_allowed_with_no_movements(self, flour: Ingredient) -> None:
        serializer = IngredientSerializer(
            instance=_with_movements(flour, any_rows=False),
            data={"base_unit": "ml", "density_g_per_ml": "0.59"},
            partial=True,
        )

        assert serializer.is_valid(), serializer.errors

    def test_changing_the_base_unit_is_refused_once_movements_exist(
        self, flour: Ingredient
    ) -> None:
        """The invariant ADR-0002 exists for: a relabel corrupts all history."""
        serializer = IngredientSerializer(
            instance=_with_movements(flour, any_rows=True),
            data={"base_unit": "ml", "density_g_per_ml": "0.59"},
            partial=True,
        )

        assert serializer.is_valid() is False
        assert "base_unit" in serializer.errors

    def test_keeping_the_same_base_unit_is_fine_even_with_movements(
        self, flour: Ingredient
    ) -> None:
        serializer = IngredientSerializer(
            instance=_with_movements(flour, any_rows=True),
            data={"base_unit": "g", "par_qty_base": "60000.000"},
            partial=True,
        )

        assert serializer.is_valid(), serializer.errors


class TestTheAdminAndTheApiAgree:
    """The admin and the API enforce one set of rules, not two lookalikes.

    Both paths used to carry their own copy of every ingredient rule and every
    message. Nothing failed when the copies drifted, which is the only reason
    drift is worth a test: the bug it prevents is silent.
    """

    @pytest.mark.parametrize(
        ("field", "overrides"),
        [
            ("density_g_per_ml", {"base_unit": "each", "density_g_per_ml": Decimal("0.59")}),
            ("catch_weight", {"base_unit": "g", "catch_weight": True}),
        ],
    )
    def test_both_paths_refuse_it_with_the_same_words(
        self, flour: Ingredient, field: str, overrides: dict[str, Any]
    ) -> None:
        for name, value in overrides.items():
            setattr(flour, name, value)

        with pytest.raises(DjangoValidationError) as model_error:
            flour.clean()

        serializer = IngredientSerializer(
            instance=flour,
            data={key: str(value) for key, value in overrides.items()},
            partial=True,
        )
        assert serializer.is_valid() is False

        from_model = model_error.value.message_dict[field][0]
        from_api = str(serializer.errors[field][0])
        assert from_api == from_model

    def test_the_api_reports_every_broken_rule_at_once(self, flour: Ingredient) -> None:
        """Two mistakes should cost one round trip, not two."""
        serializer = IngredientSerializer(
            instance=flour,
            data={"base_unit": "each", "density_g_per_ml": "0.59", "catch_weight": False},
            partial=True,
        )
        assert serializer.is_valid() is False

        serializer = IngredientSerializer(
            instance=flour,
            data={"base_unit": "g", "density_g_per_ml": "0.59", "catch_weight": True},
            partial=True,
        )

        assert serializer.is_valid() is False
        assert set(serializer.errors) == {"catch_weight"}


class TestBaseUnitGuardOnTheModel:
    """The model-level half of the same invariant."""

    def test_unsaved_instance_has_no_history_to_protect(self) -> None:
        fresh = Ingredient(name="Nuevo", base_unit="g")

        assert fresh._base_unit_changed_with_movements() is False

    def test_unchanged_base_unit_is_not_a_relabel(self, flour: Ingredient) -> None:
        assert flour._base_unit_changed_with_movements() is False

    def test_changed_base_unit_without_the_ledger_is_permitted(self, flour: Ingredient) -> None:
        """Slice 1 has not landed; there is nothing to corrupt yet."""
        flour.base_unit = "ml"

        assert flour._base_unit_changed_with_movements() is False

    def test_changed_base_unit_with_movements_is_refused(self, flour: Ingredient) -> None:
        _with_movements(flour, any_rows=True)
        flour.base_unit = "ml"

        assert flour._base_unit_changed_with_movements() is True

    def test_changed_base_unit_with_an_empty_ledger_is_permitted(self, flour: Ingredient) -> None:
        _with_movements(flour, any_rows=False)
        flour.base_unit = "ml"

        assert flour._base_unit_changed_with_movements() is False

    def test_clean_surfaces_the_guard_as_a_field_error(self, flour: Ingredient) -> None:
        _with_movements(flour, any_rows=True)
        flour.base_unit = "ml"
        flour.density_g_per_ml = Decimal("0.59")

        with pytest.raises(DjangoValidationError) as exc:
            flour.full_clean()

        assert "base_unit" in exc.value.message_dict
