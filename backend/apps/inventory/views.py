"""Stock API. Deny by default, one permission per action (ADR-0007)."""

from __future__ import annotations

import datetime as dt
from typing import cast

import django_filters
from django.db.models import QuerySet
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer

from apps.accounts.models import User
from apps.catalog.models import Ingredient
from apps.core.api.idempotency import IDEMPOTENCY_KEY, IdempotentCreateMixin, idempotent
from apps.core.api.lists import BaseListMixin
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermissionMixin
from apps.core.business_date import business_date_for
from apps.inventory import services
from apps.inventory.models import Receipt, StockCount, StockLot, StockMovement, WasteLog
from apps.inventory.serializers import (
    EXPIRY_WARNING_DAYS,
    NoBodySerializer,
    ReceiptSerializer,
    ReversalSerializer,
    StockCountSerializer,
    StockLotCreateSerializer,
    StockLotSerializer,
    StockMovementSerializer,
    StockSerializer,
    StockSummarySerializer,
    WasteSerializer,
    WasteSummarySerializer,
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
        fields = ["ingredient"]

    def filter_expiring(
        self, queryset: QuerySet[StockLot], name: str, value: bool
    ) -> QuerySet[StockLot]:
        if not value:
            return queryset
        limit = business_date_for(timezone.now()) + dt.timedelta(days=EXPIRY_WARNING_DAYS)
        # `remaining` is annotated in services.lots_with_remaining.
        return queryset.filter(remaining__gt=0, expires_on__lte=limit)  # type: ignore[misc]


@extend_schema_view(
    list=extend_schema(summary="List stock lots"),
    retrieve=extend_schema(summary="Retrieve a stock lot"),
)
class StockLotViewSet(
    EnvelopeMixin,
    RequiresPermissionMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    IdempotentCreateMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[StockLot],
):
    """No delete: a lot with history is corrected by reversing its movement."""

    filterset_class = StockLotFilter
    ordering_fields = ["expires_on", "received_on"]

    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": _WRITE,
        "update": _WRITE,
        "partial_update": _WRITE,
    }

    def get_queryset(self) -> QuerySet[StockLot]:
        return services.lots_with_remaining().select_related("ingredient__brand")

    def get_serializer_class(self) -> type[BaseSerializer[StockLot]]:
        return StockLotCreateSerializer if self.action == "create" else StockLotSerializer


class StockFilter(django_filters.FilterSet):
    status = django_filters.ChoiceFilter(
        choices=[(value, value) for value in ("out", "low", "below_par", "ok")]
    )

    class Meta:
        model = Ingredient
        fields = ["category"]


@extend_schema_view(
    list=extend_schema(summary="List stock on hand"),
    retrieve=extend_schema(summary="Stock on hand for one ingredient"),
)
class StockViewSet(  # type: ignore[misc]  # the mixin replaces filter_backends
    BaseListMixin,
    EnvelopeMixin,
    RequiresPermissionMixin,
    viewsets.ReadOnlyModelViewSet[Ingredient],
):
    serializer_class = StockSerializer
    filterset_class = StockFilter
    search_fields = ["name_es__fold"]
    filter_fields = {
        "name_es": "text",
        "category": "record",
        "brand": "record",
        "base_unit": "choice",
        "status": "choice",
        "on_hand": "quantity",
        "min_on_hand_base": "quantity",
        "par_qty_base": "quantity",
    }
    ordering_fields = ["name_es", "on_hand"]
    permission_map = {"list": _READ, "retrieve": _READ, "summary": _READ}

    def get_queryset(self) -> QuerySet[Ingredient]:
        return services.with_status(services.tracked_stock())

    @extend_schema(summary="Stock rows by status", responses={200: StockSummarySerializer})
    @action(detail=False, pagination_class=None, filterset_class=None)
    def summary(self, request: Request) -> Response:
        return Response(StockSummarySerializer(services.status_counts()).data)


@extend_schema_view(
    list=extend_schema(summary="List stock movements"),
    retrieve=extend_schema(summary="Retrieve a stock movement"),
)
class StockMovementViewSet(
    EnvelopeMixin, RequiresPermissionMixin, viewsets.ReadOnlyModelViewSet[StockMovement]
):
    serializer_class = StockMovementSerializer
    filterset_fields = ["ingredient", "lot", "movement_type"]
    ordering_fields = ["occurred_at"]
    permission_map = {"list": _READ, "retrieve": _READ, "reverse": "inventory.adjust_stock"}

    def get_queryset(self) -> QuerySet[StockMovement]:
        return StockMovement.objects.select_related("ingredient", "actor", "reversal")

    @extend_schema(
        summary="Reverse a stock movement",
        parameters=[IDEMPOTENCY_KEY],
        request=ReversalSerializer,
        responses={201: StockMovementSerializer},
    )
    @action(detail=True, methods=["post"])
    def reverse(self, request: Request, pk: str | None = None) -> Response:
        def post() -> Response:
            body = ReversalSerializer(data=request.data)
            body.is_valid(raise_exception=True)
            movement = services.reverse(
                self.get_object(), actor=cast(User, request.user), note=body.validated_data["note"]
            )
            return Response(self.get_serializer(movement).data, status=status.HTTP_201_CREATED)

        return idempotent(request, post)


@extend_schema_view(
    list=extend_schema(summary="List receipts"),
    retrieve=extend_schema(summary="Retrieve a receipt"),
)
class ReceiptViewSet(
    EnvelopeMixin,
    RequiresPermissionMixin,
    IdempotentCreateMixin,
    viewsets.ReadOnlyModelViewSet[Receipt],
):
    serializer_class = ReceiptSerializer
    search_fields = ["supplier_name", "folio"]
    ordering_fields = ["occurred_at"]
    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": _WRITE,
        "void": "inventory.adjust_stock",
    }

    def get_queryset(self) -> QuerySet[Receipt]:
        return Receipt.objects.select_related("actor").prefetch_related("lines__ingredient")

    @extend_schema(
        summary="Void a receipt",
        parameters=[IDEMPOTENCY_KEY],
        request=ReversalSerializer,
        responses={200: ReceiptSerializer},
    )
    @action(detail=True, methods=["post"])
    def void(self, request: Request, pk: str | None = None) -> Response:
        def post() -> Response:
            body = ReversalSerializer(data=request.data)
            body.is_valid(raise_exception=True)
            receipt = services.void_receipt(
                self.get_object(), actor=cast(User, request.user), note=body.validated_data["note"]
            )
            return Response(self.get_serializer(receipt).data)

        return idempotent(request, post)


class WasteFilter(django_filters.FilterSet):
    voided = django_filters.BooleanFilter(
        field_name="voided_at", lookup_expr="isnull", exclude=True
    )

    class Meta:
        model = WasteLog
        fields = ["ingredient", "reason"]


@extend_schema_view(
    list=extend_schema(summary="List waste entries"),
    retrieve=extend_schema(summary="Retrieve a waste entry"),
)
class WasteViewSet(
    EnvelopeMixin,
    RequiresPermissionMixin,
    IdempotentCreateMixin,
    viewsets.ReadOnlyModelViewSet[WasteLog],
):
    serializer_class = WasteSerializer
    filterset_class = WasteFilter
    ordering_fields = ["occurred_at"]
    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": "inventory.register_waste",
        "void": "inventory.adjust_stock",
        "summary": "inventory.view_cost",
    }

    def get_queryset(self) -> QuerySet[WasteLog]:
        return WasteLog.objects.select_related("ingredient", "actor", "voided_by")

    @extend_schema(summary="Money lost to waste", responses={200: WasteSummarySerializer})
    @action(detail=False, pagination_class=None, filterset_class=None)
    def summary(self, request: Request) -> Response:
        return Response(WasteSummarySerializer(services.waste_summary(days=30)).data)

    @extend_schema(
        summary="Void a waste entry",
        parameters=[IDEMPOTENCY_KEY],
        request=ReversalSerializer,
        responses={200: WasteSerializer},
    )
    @action(detail=True, methods=["post"])
    def void(self, request: Request, pk: str | None = None) -> Response:
        def post() -> Response:
            body = ReversalSerializer(data=request.data)
            body.is_valid(raise_exception=True)
            log = services.void_waste(
                self.get_object(), actor=cast(User, request.user), note=body.validated_data["note"]
            )
            return Response(self.get_serializer(log).data)

        return idempotent(request, post)


_COUNT = "inventory.perform_count"


@extend_schema_view(
    list=extend_schema(summary="List stock counts"),
    retrieve=extend_schema(summary="Retrieve a stock count"),
    create=extend_schema(summary="Start a stock count"),
    partial_update=extend_schema(summary="Edit a draft count"),
    destroy=extend_schema(summary="Discard a count that has not been approved"),
)
class StockCountViewSet(
    EnvelopeMixin,
    RequiresPermissionMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.ReadOnlyModelViewSet[StockCount],
):
    serializer_class = StockCountSerializer
    filterset_fields = ["state"]
    permission_map = {
        "list": _READ,
        "retrieve": _READ,
        "create": _COUNT,
        "partial_update": _COUNT,
        "add_missing": _COUNT,
        "submit": _COUNT,
        "approve": "inventory.approve_count",
        # A submitted count needs approve_count as well: see services.delete_count.
        "destroy": _COUNT,
    }

    def get_queryset(self) -> QuerySet[StockCount]:
        return StockCount.objects.prefetch_related("lines__ingredient")

    def _answer(self, count: StockCount) -> Response:
        # Read it again: the prefetched lines predate the change.
        return Response(self.get_serializer(self.get_queryset().get(pk=count.pk)).data)

    def partial_update(self, request: Request, pk: str | None = None) -> Response:
        serializer = self.get_serializer(self.get_object(), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        return self._answer(serializer.save())

    def perform_destroy(self, instance: StockCount) -> None:
        services.delete_count(instance, actor=cast(User, self.request.user))

    @extend_schema(
        summary="Add the tracked ingredients a draft count does not list",
        request=NoBodySerializer,
        responses={200: StockCountSerializer},
    )
    @action(detail=True, methods=["post"], url_path="add-missing")
    def add_missing(self, request: Request, pk: str | None = None) -> Response:
        return self._answer(services.add_missing_lines(self.get_object()))

    @extend_schema(
        summary="Submit a count for approval",
        request=NoBodySerializer,
        responses={200: StockCountSerializer},
    )
    @action(detail=True, methods=["post"])
    def submit(self, request: Request, pk: str | None = None) -> Response:
        return self._answer(
            services.submit_count(self.get_object(), actor=cast(User, request.user))
        )

    @extend_schema(
        summary="Approve a count and adjust stock",
        parameters=[IDEMPOTENCY_KEY],
        request=NoBodySerializer,
        responses={200: StockCountSerializer},
    )
    @action(detail=True, methods=["post"])
    def approve(self, request: Request, pk: str | None = None) -> Response:
        def post() -> Response:
            count = services.approve_count(self.get_object(), actor=cast(User, request.user))
            return self._answer(count)

        return idempotent(request, post)
