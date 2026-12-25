from django.db import migrations

INDEX = "catalog_ingredient_name_trgm"


class Migration(migrations.Migration):
    # Built without locking the table, which cannot happen inside a transaction.
    atomic = False

    dependencies = [
        ("catalog", "0005_ingredient_catalog_ingredient_unique_name_per_brand"),
        ("core", "0004_search_fold"),
    ]

    operations = [
        migrations.RunSQL(
            f"CREATE INDEX CONCURRENTLY IF NOT EXISTS {INDEX} ON catalog_ingredient "
            "USING gin (lower(f_unaccent(name_es)) gin_trgm_ops)",
            f"DROP INDEX CONCURRENTLY IF EXISTS {INDEX}",
        )
    ]
