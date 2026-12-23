"""Unit of measure conversion.

Three base units only -- grams, millilitres and countable each -- chosen so
every stored quantity is a Decimal in one dimension. Everything else is an
*entry* unit converted at the edge, exactly once, on the way in.

Two rules carry the whole design:

1. **Conversion happens only at the boundary.** Nothing downstream of
   :func:`to_base` ever sees a non-base unit, so no balance, cost or variance
   calculation needs to know a unit at all.
2. **Base unit is immutable once a movement exists.** Relabelling a base unit
   silently corrupts every historical quantity, which is what Odoo master
   permits and what this project refuses. Enforcement lives on the model.

All arithmetic is :class:`~decimal.Decimal`. A float anywhere in this module is
a bug.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from enum import StrEnum
from typing import Final

__all__ = [
    "BASE_QUANTUM",
    "ENTRY_UNIT_CHOICES",
    "BaseUnit",
    "Dimension",
    "EntryUnit",
    "UnitConversionError",
    "base_unit_for",
    "convert_base",
    "dimension_of",
    "to_base",
]


class UnitConversionError(ValueError):
    """A quantity could not be expressed in an ingredient's base unit."""


class Dimension(StrEnum):
    """What a unit measures. Conversion across dimensions needs a density."""

    MASS = "mass"
    VOLUME = "volume"
    COUNT = "count"


class BaseUnit(StrEnum):
    """The only units ever persisted. One per dimension."""

    GRAM = "g"
    MILLILITRE = "ml"
    EACH = "each"

    @property
    def dimension(self) -> Dimension:
        return _BASE_DIMENSION[self]


class EntryUnit(StrEnum):
    """Units a human may type or a receipt may carry."""

    # Mass
    MILLIGRAM = "mg"
    GRAM = "g"
    KILOGRAM = "kg"
    OUNCE = "oz"
    POUND = "lb"
    # Volume
    MILLILITRE = "ml"
    CENTILITRE = "cl"
    LITRE = "l"
    FLUID_OUNCE = "fl_oz"
    # Count
    EACH = "each"
    DOZEN = "dozen"


ENTRY_UNIT_CHOICES: Final[list[tuple[str, str]]] = [(u.value, u.value) for u in EntryUnit]


@dataclass(frozen=True, slots=True)
class _UnitSpec:
    """How much of the dimension's base unit one of this unit is worth."""

    dimension: Dimension
    factor: Decimal


_BASE_DIMENSION: Final[dict[BaseUnit, Dimension]] = {
    BaseUnit.GRAM: Dimension.MASS,
    BaseUnit.MILLILITRE: Dimension.VOLUME,
    BaseUnit.EACH: Dimension.COUNT,
}

_BASE_FOR_DIMENSION: Final[dict[Dimension, BaseUnit]] = {
    dimension: unit for unit, dimension in _BASE_DIMENSION.items()
}

# Exact factors. The imperial values are the international definitions, not
# rounded approximations, so a round trip loses nothing.
_UNITS: Final[dict[EntryUnit, _UnitSpec]] = {
    EntryUnit.MILLIGRAM: _UnitSpec(Dimension.MASS, Decimal("0.001")),
    EntryUnit.GRAM: _UnitSpec(Dimension.MASS, Decimal(1)),
    EntryUnit.KILOGRAM: _UnitSpec(Dimension.MASS, Decimal(1000)),
    EntryUnit.OUNCE: _UnitSpec(Dimension.MASS, Decimal("28.349523125")),
    EntryUnit.POUND: _UnitSpec(Dimension.MASS, Decimal("453.59237")),
    EntryUnit.MILLILITRE: _UnitSpec(Dimension.VOLUME, Decimal(1)),
    EntryUnit.CENTILITRE: _UnitSpec(Dimension.VOLUME, Decimal(10)),
    EntryUnit.LITRE: _UnitSpec(Dimension.VOLUME, Decimal(1000)),
    EntryUnit.FLUID_OUNCE: _UnitSpec(Dimension.VOLUME, Decimal("29.5735295625")),
    EntryUnit.EACH: _UnitSpec(Dimension.COUNT, Decimal(1)),
    EntryUnit.DOZEN: _UnitSpec(Dimension.COUNT, Decimal(12)),
}

# Base quantities are stored to three decimal places. Quantising happens here,
# at the single conversion boundary, and nowhere else.
BASE_QUANTUM: Final[Decimal] = Decimal("0.001")


def to_base(
    qty: Decimal,
    unit: EntryUnit,
    base_unit: BaseUnit,
    *,
    density_g_per_ml: Decimal | None = None,
) -> Decimal:
    """Express ``qty`` of ``unit`` in ``base_unit``.

    A mass/volume crossing needs the ingredient's density; one ratio per
    ingredient is enough in practice. Count never converts to or from mass or
    volume -- a "piece" has no intrinsic weight, and pretending otherwise is
    how catch-weight items silently corrupt stock.

    Raises:
        UnitConversionError: on a dimension mismatch with no usable density,
            a non-finite quantity, or a non-positive density.
    """
    if not qty.is_finite():
        raise UnitConversionError(f"Quantity must be finite, got {qty!r}.")

    spec = _UNITS[unit]
    target_dimension = base_unit.dimension

    if spec.dimension is target_dimension:
        return _quantize(qty * spec.factor)

    if Dimension.COUNT in (spec.dimension, target_dimension):
        raise UnitConversionError(
            f"Cannot convert {unit.value} ({spec.dimension.value}) to "
            f"{base_unit.value} ({target_dimension.value}): countable units "
            f"have no mass or volume equivalence."
        )

    density = _validated_density(density_g_per_ml, unit, base_unit)

    # Normalise to the source dimension's own base first, then cross over once.
    in_source_base = qty * spec.factor
    if target_dimension is Dimension.MASS:
        converted = in_source_base * density  # ml -> g
    else:
        converted = in_source_base / density  # g -> ml

    return _quantize(converted)


def convert_base(
    qty_base: Decimal,
    from_base: BaseUnit,
    to: BaseUnit,
    *,
    density_g_per_ml: Decimal | None = None,
) -> Decimal:
    """Convert a quantity already in one base unit into another base unit."""
    return to_base(
        qty_base,
        EntryUnit(from_base.value),
        to,
        density_g_per_ml=density_g_per_ml,
    )


def base_unit_for(dimension: Dimension) -> BaseUnit:
    """The base unit that persists quantities in ``dimension``."""
    return _BASE_FOR_DIMENSION[dimension]


def dimension_of(unit: EntryUnit) -> Dimension:
    """What ``unit`` measures."""
    return _UNITS[unit].dimension


def _validated_density(density: Decimal | None, unit: EntryUnit, base_unit: BaseUnit) -> Decimal:
    if density is None:
        raise UnitConversionError(
            f"Converting {unit.value} to {base_unit.value} crosses mass and "
            f"volume, which requires density_g_per_ml on the ingredient."
        )
    if not density.is_finite() or density <= 0:
        raise UnitConversionError(f"density_g_per_ml must be finite and positive, got {density!r}.")
    return density


def _quantize(value: Decimal) -> Decimal:
    """Round to the stored precision. ROUND_HALF_UP, once, here."""
    try:
        return value.quantize(BASE_QUANTUM, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:  # overflows the stored column
        raise UnitConversionError(
            f"Converted quantity {value!r} does not fit the stored precision."
        ) from exc
