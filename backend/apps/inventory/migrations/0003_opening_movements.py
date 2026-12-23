"""Give every lot still in stock its receiving movement, so the ledger starts true.

Lots already marked used up get none: their balance is zero either way.
"""

from __future__ import annotations

import datetime as dt
from typing import Any

from django.db import migrations
from django.utils import timezone


def create_opening_movements(apps: Any, schema_editor: Any) -> None:
    StockLot = apps.get_model("inventory", "StockLot")
    StockMovement = apps.get_model("inventory", "StockMovement")

    for lot in StockLot.objects.filter(active=True).select_related("ingredient"):
        if StockMovement.objects.filter(lot_id=lot.pk).exists():
            continue
        StockMovement.objects.create(
            ingredient_id=lot.ingredient_id,
            lot_id=lot.pk,
            delta_base=lot.qty_base,
            movement_type="purchase_receive",
            unit_cost_base=lot.ingredient.current_unit_cost or None,
            business_date=lot.received_on,
            occurred_at=timezone.make_aware(dt.datetime.combine(lot.received_on, dt.time(12))),
            note="Opening balance",
        )


class Migration(migrations.Migration):

    dependencies = [("inventory", "0002_ledger")]

    operations = [migrations.RunPython(create_opening_movements, migrations.RunPython.noop)]
