"""Translated fields.

modeltranslation reads this module at startup (via the app's ``ready()``) and
adds one real column per field per language -- ``name_es``, ``name_en``. Real
columns are the point: indexes, unique constraints and ORDER BY stay ordinary
SQL (ADR-0003).

Adding a third language means a migration. With es/en fixed, that is the
accepted cost.
"""

from modeltranslation.translator import TranslationOptions, register

from apps.catalog.models import Category, Ingredient


@register(Category)
class CategoryTranslationOptions(TranslationOptions):
    fields = ("name",)
    required_languages = ("es",)


@register(Ingredient)
class IngredientTranslationOptions(TranslationOptions):
    fields = ("name",)
    required_languages = ("es",)
