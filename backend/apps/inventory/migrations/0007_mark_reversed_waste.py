"""Waste reversed row by row, before entries could be voided, is marked void."""

from django.db import migrations


def mark(apps, schema_editor):
    WasteLog = apps.get_model("inventory", "WasteLog")
    StockMovement = apps.get_model("inventory", "StockMovement")
    for log in WasteLog.objects.filter(voided_at__isnull=True).iterator():
        rows = StockMovement.objects.filter(waste_log=log)
        # Partly reversed entries stay as they are: voiding one reverses the rest.
        if not rows or rows.filter(reversal__isnull=True).exists():
            continue
        last = StockMovement.objects.filter(reverses__waste_log=log).order_by("-pk").first()
        log.voided_at = last.occurred_at
        log.voided_by = last.actor
        log.void_reason = last.note
        log.save(update_fields=["voided_at", "voided_by", "void_reason"])


class Migration(migrations.Migration):
    dependencies = [("inventory", "0006_waste_void")]

    operations = [migrations.RunPython(mark, migrations.RunPython.noop)]
