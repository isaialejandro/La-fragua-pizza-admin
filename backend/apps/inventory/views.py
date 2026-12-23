"""Lot API. Deny by default, one permission per action (ADR-0007)."""

from __future__ import annotations

import datetime as dt

import django_filters
from django.db.models import QuerySet
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.serializers import BaseSerializer

from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin
from apps.core.business_date import business_date_for
from apps.inventory.models import StockLot
from apps.inventory.serializers import (
    EXPIRY_WARNING_DAYS,
    StockLotCreateSerializer,
    StockLotSerializer,
)

_READ = "inventory.view_stock"
_WRITE = "inventory.register_purchase"


class StockLotFilter(django_filters.FilterSet):
    expiring = django_filters.BooleanFilter(
        method="filter_expiring",
        help_text="Lots in stock that expire within a week, or already have.",
    )

    class Meta:
        model = StockLot
        fields = ["ingredient", "active"]

    def filter_expiring(
        self, queryset: QuerySet[StockLot], name: str, value: bool
    ) -> QuerySet[StockLot]:
        if not value:
            return queryset
        limit = business_date_for(timezone.now()) + dt.timedelta(days=EXPIRY_WARNING_DAYS)
        return queryset.filter(active=True, expires_on__lte=limit)


@extend_schema_view(
    list=extend_schema(summary="List stock lots"),
    retrieve=extend_schema(summary="Retrieve a stock lot"),
)
class StockLotViewSet(EnvelopeMixin, RequiresPermissionMixin, viewsets.ModelViewSet[StockLot]):
    filterset_class = StockLotFilter
    ordering_fields = ["expires_on", "received_on"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": _WRITE,
        "update": _WRITE,
        "partial_update": _WRITE,
        "destroy": _WRITE,
    }

    def get_queryset(self) -> QuerySet[StockLot]:
        return StockLot.objects.select_related("ingredient__brand").all()

    def get_serializer_class(self) -> type[BaseSerializer[StockLot]]:
        return StockLotCreateSerializer if self.action == "create" else StockLotSerializer
