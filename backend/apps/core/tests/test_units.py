"""Unit conversion tests, including property-based ones.

The property tests matter more than the examples here. UoM conversion bugs are
the highest-rated risk in the plan precisely because they are silent: a wrong
factor does not crash, it just makes every cost and balance subtly wrong
forever.
"""

from __future__ import annotations

from decimal import Decimal

import pytest
from hypothesis import assume, given, settings
from hypothesis import strategies as st

from apps.core.units import (
    BASE_QUANTUM,
    BaseUnit,
    Dimension,
    EntryUnit,
    UnitConversionError,
    base_unit_for,
    convert_base,
    dimension_of,
    to_base,
)

pytestmark = [pytest.mark.unit, pytest.mark.usefixtures("in_english")]


# --------------------------------------------------------------- examples ----


@pytest.mark.parametrize(
    ("qty", "unit", "base", "expected"),
    [
        (Decimal("1"), EntryUnit.KILOGRAM, BaseUnit.GRAM, Decimal("1000.000")),
        (Decimal("25"), EntryUnit.KILOGRAM, BaseUnit.GRAM, Decimal("25000.000")),
        (Decimal("1"), EntryUnit.POUND, BaseUnit.GRAM, Decimal("453.592")),
        (Decimal("1"), EntryUnit.OUNCE, BaseUnit.GRAM, Decimal("28.350")),
        (Decimal("1"), EntryUnit.LITRE, BaseUnit.MILLILITRE, Decimal("1000.000")),
        (Decimal("1"), EntryUnit.CENTILITRE, BaseUnit.MILLILITRE, Decimal("10.000")),
        (Decimal("1"), EntryUnit.DOZEN, BaseUnit.EACH, Decimal("12.000")),
        (Decimal("3"), EntryUnit.EACH, BaseUnit.EACH, Decimal("3.000")),
    ],
)
def test_converts_within_a_dimension(
    qty: Decimal, unit: EntryUnit, base: BaseUnit, expected: Decimal
) -> None:
    assert to_base(qty, unit, base) == expected


def test_converts_volume_to_mass_using_density() -> None:
    # Olive oil, 0.918 g/ml: one litre weighs 918 g.
    result = to_base(
        Decimal("1"), EntryUnit.LITRE, BaseUnit.GRAM, density_g_per_ml=Decimal("0.918")
    )
    assert result == Decimal("918.000")


def test_converts_mass_to_volume_using_density() -> None:
    result = to_base(
        Decimal("918"), EntryUnit.GRAM, BaseUnit.MILLILITRE, density_g_per_ml=Decimal("0.918")
    )
    assert result == Decimal("1000.000")


def test_quantizes_to_three_decimal_places() -> None:
    # 1 oz is 28.349523125 g exactly; stored precision is three places.
    assert to_base(Decimal("1"), EntryUnit.OUNCE, BaseUnit.GRAM) == Decimal("28.350")


def test_rounds_half_up_not_half_even() -> None:
    # 0.0005 g must round away from zero, not to the even digit.
    assert to_base(Decimal("0.0005"), EntryUnit.GRAM, BaseUnit.GRAM) == Decimal("0.001")


# --------------------------------------------------------------- refusals ----


def test_refuses_cross_dimension_without_density() -> None:
    with pytest.raises(UnitConversionError, match="needs a density"):
        to_base(Decimal("1"), EntryUnit.LITRE, BaseUnit.GRAM)


@pytest.mark.parametrize(
    ("unit", "base"),
    [
        (EntryUnit.EACH, BaseUnit.GRAM),
        (EntryUnit.DOZEN, BaseUnit.MILLILITRE),
        (EntryUnit.KILOGRAM, BaseUnit.EACH),
        (EntryUnit.LITRE, BaseUnit.EACH),
    ],
)
def test_refuses_count_crossings_even_with_a_density(unit: EntryUnit, base: BaseUnit) -> None:
    """A piece has no intrinsic weight. A density must not rescue this."""
    with pytest.raises(UnitConversionError, match="counted units"):
        to_base(Decimal("1"), unit, base, density_g_per_ml=Decimal("0.918"))


@pytest.mark.parametrize("density", [Decimal("0"), Decimal("-1"), Decimal("NaN")])
def test_refuses_unusable_density(density: Decimal) -> None:
    with pytest.raises(UnitConversionError):
        to_base(Decimal("1"), EntryUnit.LITRE, BaseUnit.GRAM, density_g_per_ml=density)


@pytest.mark.parametrize("qty", [Decimal("NaN"), Decimal("Infinity"), Decimal("-Infinity")])
def test_refuses_non_finite_quantity(qty: Decimal) -> None:
    with pytest.raises(UnitConversionError, match="finite"):
        to_base(qty, EntryUnit.GRAM, BaseUnit.GRAM)


def test_refuses_quantity_that_overflows_stored_precision() -> None:
    with pytest.raises(UnitConversionError, match="out of range"):
        to_base(Decimal("1E+40"), EntryUnit.KILOGRAM, BaseUnit.GRAM)


# --------------------------------------------------------- property-based ----

_sane_quantities = st.decimals(
    min_value=Decimal("0.001"),
    max_value=Decimal("1000000"),
    allow_nan=False,
    allow_infinity=False,
    places=3,
)

_sane_densities = st.decimals(
    min_value=Decimal("0.1"),
    max_value=Decimal("5"),
    allow_nan=False,
    allow_infinity=False,
    places=3,
)


@given(qty=_sane_quantities)
def test_base_unit_to_itself_is_identity(qty: Decimal) -> None:
    for base in BaseUnit:
        entry = EntryUnit(base.value)
        assert to_base(qty, entry, base) == qty.quantize(BASE_QUANTUM)


@given(qty=_sane_quantities)
def test_kilogram_gram_scaling_is_exactly_one_thousand(qty: Decimal) -> None:
    in_grams = to_base(qty, EntryUnit.KILOGRAM, BaseUnit.GRAM)
    assert in_grams == (qty * 1000).quantize(BASE_QUANTUM)


@given(qty=_sane_quantities, density=_sane_densities)
@settings(max_examples=200)
def test_mass_volume_round_trip_stays_within_tolerance(qty: Decimal, density: Decimal) -> None:
    """g -> ml -> g must not drift further than the stored precision allows.

    Two quantisations happen, so the tolerance is scaled by the density rather
    than zero. A larger drift than that means a factor is wrong.
    """
    assume(density > 0)

    as_ml = to_base(qty, EntryUnit.GRAM, BaseUnit.MILLILITRE, density_g_per_ml=density)
    back = to_base(as_ml, EntryUnit.MILLILITRE, BaseUnit.GRAM, density_g_per_ml=density)

    tolerance = BASE_QUANTUM * density + BASE_QUANTUM
    assert abs(back - qty) <= tolerance


@given(qty=_sane_quantities)
def test_monotonicity_within_a_dimension(qty: Decimal) -> None:
    """More of a unit is never less in base units."""
    smaller = to_base(qty, EntryUnit.KILOGRAM, BaseUnit.GRAM)
    larger = to_base(qty + Decimal("1"), EntryUnit.KILOGRAM, BaseUnit.GRAM)
    assert larger > smaller


@given(qty=_sane_quantities)
def test_conversion_always_returns_a_decimal(qty: Decimal) -> None:
    result = to_base(qty, EntryUnit.POUND, BaseUnit.GRAM)
    assert isinstance(result, Decimal)


# --------------------------------------------------------------- helpers ----


def test_dimension_lookups_agree() -> None:
    assert dimension_of(EntryUnit.KILOGRAM) is Dimension.MASS
    assert dimension_of(EntryUnit.LITRE) is Dimension.VOLUME
    assert dimension_of(EntryUnit.DOZEN) is Dimension.COUNT

    assert base_unit_for(Dimension.MASS) is BaseUnit.GRAM
    assert base_unit_for(Dimension.VOLUME) is BaseUnit.MILLILITRE
    assert base_unit_for(Dimension.COUNT) is BaseUnit.EACH

    for base in BaseUnit:
        assert base_unit_for(base.dimension) is base


def test_convert_base_crosses_dimensions() -> None:
    result = convert_base(
        Decimal("1000"),
        BaseUnit.MILLILITRE,
        BaseUnit.GRAM,
        density_g_per_ml=Decimal("0.918"),
    )
    assert result == Decimal("918.000")
