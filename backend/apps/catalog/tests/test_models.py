"""Catalog model-level invariants.

The API tests cover the same rules through HTTP. These assert them at the model
and database layer, which is what protects the admin, a data migration and any
management command -- none of which go through a serializer.
"""

from __future__ import annotations

from decimal import Decimal

import pytest
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils import translation

from apps.catalog.models import Category, Ingredient, PurchasePackage
from apps.core.units import BaseUnit, Dimension

pytestmark = [pytest.mark.django_db, pytest.mark.integration]


class TestIngredientClean:
    def test_a_countable_ingredient_cannot_have_a_density(self) -> None:
        ingredient = Ingredient(name="Pepperoni", base_unit="each", density_g_per_ml=Decimal("0.9"))

        with pytest.raises(ValidationError) as exc:
            ingredient.full_clean()

        assert "density_g_per_ml" in exc.value.message_dict

    def test_catch_weight_requires_a_countable_base_unit(self) -> None:
        ingredient = Ingredient(name="Jamon", base_unit="g", catch_weight=True)

        with pytest.raises(ValidationError) as exc:
            ingredient.full_clean()

        assert "catch_weight" in exc.value.message_dict

    def test_catch_weight_is_fine_on_a_countable_item(self) -> None:
        Ingredient(name="Pollo entero", base_unit="each", catch_weight=True).full_clean()

    def test_a_mass_ingredient_may_carry_a_density(self) -> None:
        Ingredient(name="Miel", base_unit="g", density_g_per_ml=Decimal("1.42000")).full_clean()

    def test_changing_the_base_unit_is_allowed_while_no_movements_exist(
        self, flour: Ingredient
    ) -> None:
        """Slice 1 adds the ledger; until then the relabel has nothing to corrupt."""
        flour.base_unit = "ml"
        flour.density_g_per_ml = Decimal("0.59")

        flour.full_clean()


class TestIngredientProperties:
    @pytest.mark.parametrize(
        ("base_unit", "expected"),
        [("g", Dimension.MASS), ("ml", Dimension.VOLUME), ("each", Dimension.COUNT)],
    )
    def test_dimension_follows_the_base_unit(self, base_unit: str, expected: Dimension) -> None:
        assert Ingredient(name="X", base_unit=base_unit).dimension is expected

    def test_base_unit_enum_round_trips(self, flour: Ingredient) -> None:
        assert flour.base_unit_enum is BaseUnit.GRAM

    def test_str_is_the_name(self, flour: Ingredient) -> None:
        assert str(flour) == "Harina 000"


class TestIngredientConstraints:
    def test_a_zero_density_is_refused_by_the_database(self) -> None:
        with pytest.raises(IntegrityError), transaction.atomic():
            Ingredient.objects.create(name="Raro", base_unit="ml", density_g_per_ml=Decimal("0"))

    def test_a_negative_par_level_is_refused_by_the_database(self) -> None:
        with pytest.raises(IntegrityError), transaction.atomic():
            Ingredient.objects.create(name="Raro", base_unit="g", par_qty_base=Decimal("-1.000"))

    def test_a_category_in_use_cannot_be_deleted(
        self, flour: Ingredient, category: Category
    ) -> None:
        """PROTECT, not CASCADE: deleting a category must not delete stock items."""
        with pytest.raises(ProtectedError):
            category.delete()


class TestPurchasePackage:
    def test_a_zero_quantity_is_refused_by_the_database(self, flour: Ingredient) -> None:
        with pytest.raises(IntegrityError), transaction.atomic():
            PurchasePackage.objects.create(
                ingredient=flour, label="Vacio", qty_in_base=Decimal("0")
            )

    def test_a_label_is_unique_per_ingredient(self, flour: Ingredient) -> None:
        PurchasePackage.objects.create(
            ingredient=flour, label="Costal", qty_in_base=Decimal("25000.000")
        )

        with pytest.raises(IntegrityError), transaction.atomic():
            PurchasePackage.objects.create(
                ingredient=flour, label="Costal", qty_in_base=Decimal("1000.000")
            )

    def test_the_same_label_on_another_ingredient_is_fine(
        self, flour: Ingredient, olive_oil: Ingredient
    ) -> None:
        for ingredient in (flour, olive_oil):
            PurchasePackage.objects.create(
                ingredient=ingredient, label="Caja", qty_in_base=Decimal("1000.000")
            )

        assert PurchasePackage.objects.filter(label="Caja").count() == 2

    def test_deleting_an_ingredient_removes_its_packages(
        self, flour_sack: PurchasePackage, flour: Ingredient
    ) -> None:
        """CASCADE here is right: a package has no meaning without its ingredient."""
        package_pk = flour_sack.pk
        flour.delete()

        assert not PurchasePackage.objects.filter(pk=package_pk).exists()

    def test_str_names_both(self, flour_sack: PurchasePackage) -> None:
        assert str(flour_sack) == "Harina 000: Costal 25 kg"


class TestTranslations:
    def test_spanish_and_english_columns_are_independent(self) -> None:
        ingredient = Ingredient.objects.create(
            name_es="Queso mozzarella", name_en="Mozzarella cheese", base_unit="g"
        )
        reloaded = Ingredient.objects.get(pk=ingredient.pk)

        assert reloaded.name_es == "Queso mozzarella"  # type: ignore[attr-defined]
        assert reloaded.name_en == "Mozzarella cheese"  # type: ignore[attr-defined]

    def test_the_active_language_drives_the_plain_attribute(self) -> None:
        ingredient = Ingredient.objects.create(name_es="Harina", name_en="Flour", base_unit="g")

        with translation.override("es"):
            assert Ingredient.objects.get(pk=ingredient.pk).name == "Harina"
        with translation.override("en"):
            assert Ingredient.objects.get(pk=ingredient.pk).name == "Flour"

    def test_english_falls_back_to_spanish_when_absent(self) -> None:
        ingredient = Ingredient.objects.create(name_es="Chorizo", base_unit="g")

        with translation.override("en"):
            assert Ingredient.objects.get(pk=ingredient.pk).name == "Chorizo"


class TestCategory:
    def test_str_is_the_name(self, category: Category) -> None:
        assert str(category) == "Lacteos"

    def test_slug_is_unique(self, category: Category) -> None:
        with pytest.raises(IntegrityError), transaction.atomic():
            Category.objects.create(name="Otro", slug="lacteos")

    def test_ordering_is_by_sort_order_then_slug(self) -> None:
        Category.objects.create(name="B", slug="b", sort_order=1)
        Category.objects.create(name="A", slug="a", sort_order=2)

        assert [c.slug for c in Category.objects.all()] == ["b", "a"]
