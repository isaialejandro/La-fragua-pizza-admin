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

from apps.catalog.models import Brand, Category, Ingredient, PurchasePackage
from apps.catalog.serializers import (
    BrandSerializer,
    CategorySerializer,
    IngredientSerializer,
    PurchasePackageSerializer,
    PurchasePackageWriteSerializer,
    sees_prices,
)
from apps.core.api.lists import BaseListMixin
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin

_READ = "catalog.view_catalog"

# One name per record (ADR-0012). `name_es` stays the API's ordering key.
_NAME_SEARCH = ["name_es"]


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
    ordering_fields = ["sort_order", "slug", "name_es"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "catalog.manage_categories",
        "update": "catalog.manage_categories",
        "partial_update": "catalog.manage_categories",
        "destroy": "catalog.manage_categories",
    }


@extend_schema_view(
    list=extend_schema(summary="List brands"),
    retrieve=extend_schema(summary="Retrieve a brand"),
)
class BrandViewSet(EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[Brand]):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer

    filterset_fields = ["active"]
    search_fields = ["name"]
    ordering_fields = ["sort_order", "slug", "name"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "catalog.manage_brands",
        "update": "catalog.manage_brands",
        "partial_update": "catalog.manage_brands",
        "destroy": "catalog.manage_brands",
    }


@extend_schema_view(
    list=extend_schema(summary="List ingredients"),
    retrieve=extend_schema(summary="Retrieve an ingredient"),
)
class IngredientViewSet(
    BaseListMixin, EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[Ingredient]
):
    serializer_class = IngredientSerializer

    filterset_fields = ["category", "brand", "base_unit", "active", "is_tracked", "is_produced"]
    search_fields = ["name_es__fold"]
    filter_fields = {
        "name_es": "text",
        "category": "record",
        "brand": "record",
        "base_unit": "choice",
        "active": "boolean",
        "is_tracked": "boolean",
        "par_qty_base": "quantity",
        "min_on_hand_base": "quantity",
        "updated_at": "date",
    }

    @property
    def ordering_fields(self) -> list[str]:
        fields = ["name_es", "base_unit", "par_qty_base", "min_on_hand_base", "updated_at"]
        # Sorting by cost would rank what the response withholds.
        return [*fields, "current_unit_cost"] if sees_prices(self.request) else fields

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
            Ingredient.objects.select_related("category", "brand")
            .prefetch_related("purchase_packages")
            .order_by("name_es", "pk")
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

    @property
    def ordering_fields(self) -> list[str]:
        fields = ["label", "qty_in_base"]
        return [*fields, "last_price"] if sees_prices(self.request) else fields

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
