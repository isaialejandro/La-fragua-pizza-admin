from django.db import migrations

INDEXES = {
    "sales_order_folio_trgm": ("sales_order", "folio"),
    "sales_order_customer_trgm": ("sales_order", "customer_name"),
    "sales_product_name_trgm": ("sales_saleproduct", "name"),
}


class Migration(migrations.Migration):
    # Built without locking the tables, which cannot happen inside a transaction.
    atomic = False

    dependencies = [
        ("sales", "0003_order_identity_and_voids"),
        ("core", "0004_search_fold"),
    ]

    operations = [
        migrations.RunSQL(
            f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {name} ON {table} "
            f"USING gin (lower(f_unaccent({column})) gin_trgm_ops)",
            f"DROP INDEX CONCURRENTLY IF EXISTS {name}",
        )
        for name, (table, column) in INDEXES.items()
    ]
