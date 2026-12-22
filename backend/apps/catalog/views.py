"""Catalog API.

Every viewset declares a permission per action. An undeclared action is denied
(see :mod:`apps.core.api.permissions`), so the matrix is enforced by omission
as well as by assertion.
"""

from __future__ import annotations

from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.serializers import BaseSerializer

from apps.catalog.models import Category, Ingredient, PurchasePackage
from apps.catalog.serializers import (
    CategorySerializer,
    IngredientSerializer,
    PurchasePackageSerializer,
    PurchasePackageWriteSerializer,
)
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin

_READ = "catalog.view_catalog"

# Searching a bilingual catalogue has to reach both columns, or an English
# search finds nothing the day somebody fills in `name_en` (ADR-0003).
_NAME_SEARCH = ["name_es", "name_en"]


@extend_schema_view(
    list=extend_schema(summary="List categories"),
    retrieve=extend_schema(summary="Retrieve a category"),
)
class CategoryViewSet(EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[Category]):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    filterset_fields = ["active"]
    search_fields = _NAME_SEARCH
    # Whitelisted, not open: `ordering` reaches the ORM, and an unrestricted
    # list lets a caller order by any traversable relation.
    ordering_fields = ["sort_order", "slug", "name_es", "name_en"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "catalog.manage_categories",
        "update": "catalog.manage_categories",
        "partial_update": "catalog.manage_categories",
        "destroy": "catalog.manage_categories",
    }


@extend_schema_view(
    list=extend_schema(summary="List ingredients"),
    retrieve=extend_schema(summary="Retrieve an ingredient"),
)
class IngredientViewSet(EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[Ingredient]):
    serializer_class = IngredientSerializer

    filterset_fields = ["category", "base_unit", "active", "is_tracked", "is_produced"]
    search_fields = _NAME_SEARCH
    ordering_fields = [
        "name_es",
        "name_en",
        "base_unit",
        "current_unit_cost",
        "par_qty_base",
        "min_on_hand_base",
        "updated_at",
    ]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "catalog.manage_products",
        "update": "catalog.manage_products",
        "partial_update": "catalog.manage_products",
        "destroy": "catalog.manage_products",
    }

    def get_queryset(self) -> QuerySet[Ingredient]:
        # prefetch_related, not a join: one ingredient has many packages, and
        # serialising a page of 50 without this is 51 queries.
        return (
            Ingredient.objects.select_related("category")
            .prefetch_related("purchase_packages")
            .all()
        )


@extend_schema_view(
    list=extend_schema(summary="List purchase packages"),
    retrieve=extend_schema(summary="Retrieve a purchase package"),
)
class PurchasePackageViewSet(
    EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[PurchasePackage]
):
    filterset_fields = ["ingredient", "active"]
    search_fields = ["label", "supplier_name"]
    ordering_fields = ["label", "last_price", "qty_in_base"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "catalog.manage_products",
        "update": "catalog.manage_products",
        "partial_update": "catalog.manage_products",
        "destroy": "catalog.manage_products",
    }

    def get_queryset(self) -> QuerySet[PurchasePackage]:
        return PurchasePackage.objects.select_related("ingredient").all()

    def get_serializer_class(self) -> type[BaseSerializer[PurchasePackage]]:
        if self.action in {"create", "update", "partial_update"}:
            return PurchasePackageWriteSerializer
        return PurchasePackageSerializer
