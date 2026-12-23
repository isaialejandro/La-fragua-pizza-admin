"""Catalog admin, with the translation tabs modeltranslation provides."""

from __future__ import annotations

from typing import Any

from django.contrib import admin
from django.http import HttpRequest
from django.utils.translation import gettext_lazy as _
from modeltranslation.admin import TabbedTranslationAdmin
from unfold.admin import ModelAdmin

from apps.catalog.models import Brand, Category, Ingredient, PurchasePackage


class PurchasePackageInline(admin.TabularInline):
    model = PurchasePackage
    extra = 0
    fields = ["label", "qty_in_base", "last_price", "supplier_name", "active"]


@admin.register(Category)
class CategoryAdmin(ModelAdmin, TabbedTranslationAdmin):
    list_display = ["name", "slug", "sort_order", "active"]
    list_filter = ["active"]
    search_fields = ["name", "slug"]
    prepopulated_fields = {"slug": ("name",)}


@admin.register(Brand)
class BrandAdmin(ModelAdmin):
    list_display = ["name", "slug", "sort_order", "active"]
    list_filter = ["active"]
    search_fields = ["name", "slug"]
    prepopulated_fields = {"slug": ("name",)}


@admin.register(Ingredient)
class IngredientAdmin(ModelAdmin, TabbedTranslationAdmin):
    list_display = [
        "name",
        "category",
        "brand",
        "base_unit",
        "density_g_per_ml",
        "par_qty_base",
        "is_tracked",
        "active",
    ]
    list_filter = ["active", "is_tracked", "is_produced", "base_unit", "count_frequency"]
    search_fields = ["name"]
    autocomplete_fields = ["category", "brand"]
    inlines = [PurchasePackageInline]

    fieldsets = (
        (None, {"fields": ("name", "category", "brand", "active")}),
        (
            _("Measurement"),
            {
                "fields": ("base_unit", "density_g_per_ml", "catch_weight"),
                "description": _(
                    "The base unit cannot be changed once stock movements exist. "
                    "A density is only needed to convert between weight and volume."
                ),
            },
        ),
        (_("Cost"), {"fields": ("current_unit_cost",)}),
        (
            _("Stock policy"),
            {"fields": ("is_tracked", "is_produced", "par_qty_base", "min_on_hand_base")},
        ),
        (
            _("Shelf life"),
            {"fields": ("default_shelf_life_days", "due_type", "count_frequency")},
        ),
    )

    def get_readonly_fields(self, request: HttpRequest, obj: Any = None) -> tuple[str, ...]:
        """Lock the base unit in the UI once the ingredient exists.

        The model still enforces it -- this only removes the temptation.
        """
        if obj is not None:
            return ("base_unit",)
        return ()


@admin.register(PurchasePackage)
class PurchasePackageAdmin(ModelAdmin):
    list_display = ["ingredient", "label", "qty_in_base", "last_price", "supplier_name", "active"]
    list_filter = ["active", "supplier_name"]
    search_fields = ["label", "ingredient__name", "supplier_name"]
    autocomplete_fields = ["ingredient"]

    def get_queryset(self, request: HttpRequest) -> Any:
        return super().get_queryset(request).select_related("ingredient")
