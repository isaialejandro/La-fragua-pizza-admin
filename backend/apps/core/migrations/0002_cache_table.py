"""The cache lives in Postgres, so every worker sees the same counters.

Django's own ``createcachetable`` is a management command, which means it has
to be remembered on every deploy and on every developer's machine. A migration
cannot be forgotten, and this project already runs migrations on deploy.
"""

from django.core.cache import caches
from django.core.management import call_command
from django.db import migrations


def create_cache_table(apps, schema_editor):  # type: ignore[no-untyped-def]
    call_command("createcachetable", database=schema_editor.connection.alias, verbosity=0)


def drop_cache_table(apps, schema_editor):  # type: ignore[no-untyped-def]
    table = caches["default"].__dict__.get("_table", "django_cache")
    schema_editor.execute(f'DROP TABLE IF EXISTS "{table}"')


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(create_cache_table, drop_cache_table),
    ]
