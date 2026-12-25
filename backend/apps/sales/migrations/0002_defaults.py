"""The Mexican defaults and the sizes and extras the till already had.

Figures: docs/specs/product-costing.md §3. Nobody has a legal default for employer
contributions, energy, water, markup or rounding, so those wait for the owner.
"""

import datetime as dt
from decimal import Decimal

from django.db import migrations

_NOTE_2027 = "Mexico 2027 (DOF 2026-12-21), applied ahead of 1 January. Verify with your accountant."

DEFAULTS = [
    ("iva_percent", "16", dt.date(2014, 1, 1), "LIVA, prepared food"),
    ("daily_wage", "406.70", dt.date(2026, 1, 1), f"Professional minimum, cook. {_NOTE_2027}"),
    ("weekly_hours", "46", dt.date(2026, 1, 1), f"Maximum working week. {_NOTE_2027}"),
    ("integration_factor", "1.0493", dt.date(2026, 1, 1), f"Legal minimum benefits. {_NOTE_2027}"),
]

OPTIONS = [
    ("size", "Chica", "0"),
    ("size", "Mediana", "30"),
    ("size", "Grande", "60"),
    ("extra", "Queso extra", "25"),
    ("extra", "Orilla rellena", "35"),
    ("extra", "Tocino", "30"),
]


def seed(apps, schema_editor):
    values = apps.get_model("sales", "ParameterValue")
    values.objects.bulk_create(
        values(key=key, source="default", value=Decimal(value), effective_from=day, note=note)
        for key, value, day, note in DEFAULTS
    )
    options = apps.get_model("sales", "MenuOption")
    options.objects.bulk_create(
        options(category="pizza", kind=kind, name=name, price=Decimal(price), cost=Decimal(0))
        for kind, name, price in OPTIONS
    )


class Migration(migrations.Migration):
    dependencies = [("sales", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
