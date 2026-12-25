"""Substring search that ignores case and accents, and can use an index."""

from django.contrib.postgres.operations import TrigramExtension
from django.db import migrations

# `unaccent` is only STABLE, and an index expression must be IMMUTABLE.
FOLD = """
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$
"""


class Migration(migrations.Migration):
    dependencies = [("core", "0003_unaccent")]

    operations = [
        TrigramExtension(),
        migrations.RunSQL(FOLD, "DROP FUNCTION IF EXISTS f_unaccent(text)"),
    ]
