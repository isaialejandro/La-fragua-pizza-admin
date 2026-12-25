"""Sales API. Deny by default, one permission per action (ADR-0007)."""

from __future__ import annotations

from functools import partial
from typing import Any, cast

from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.serializers import BaseSerializer
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.core.api.idempotency import IDEMPOTENCY_KEY, IdempotentCreateMixin, idempotent
from apps.core.api.lists import BaseListMixin
from apps.core.api.mixins import EnvelopeMixin
from apps.core.api.permissions import RequiresPermission, RequiresPermissionMixin
from apps.sales import services
from apps.sales.models import (
    CostLine,
    ExpenseType,
    MenuOption,
    Order,
    ParameterValue,
    SaleProduct,
)
from apps.sales.serializers import (
    ExpenseTypeSerializer,
    MenuOptionSerializer,
    MenuSerializer,
    OrderCostsSerializer,
    OrderCreateSerializer,
    OrderSerializer,
    ParameterSerializer,
    ParameterValueSerializer,
    PreviewResultSerializer,
    PreviewSerializer,
    PublishSerializer,
    SaleProductSerializer,
    VoidRequestSerializer,
)

_MENU = "sales.view_menu"
_ORDER = "sales.create_order"
_COSTS = "sales.view_costing"
_MANAGE = "sales.manage_costing"
_PUBLISH = "sales.manage_prices"
_VOID = "sales.void_ticket"


class _SeesCosts(BasePermission):
    """Every costing answer carries costs, also the answer to a write."""

    def has_permission(self, request: Request, view: APIView) -> bool:
        return request.user.has_perm(_COSTS)


class _CostingMixin(RequiresPermissionMixin):
    permission_classes: Any = [RequiresPermission, _SeesCosts]


_MASTER_DATA = {
    "list": _COSTS,
    "retrieve": _COSTS,
    "create": _MANAGE,
    "partial_update": _MANAGE,
}


class MenuView(EnvelopeMixin, RequiresPermissionMixin, APIView):
    """What the till sells: published prices, IVA included, and no cost."""

    permission_map = {"get": _MENU, "head": _MENU, "options": _MENU}

    @extend_schema(summary="The menu", responses=MenuSerializer)
    def get(self, request: Request) -> Response:
        # shortcut: unpaginated, a pizzeria menu fits one answer; page it past a few hundred.
        products = services.on_menu()
        menu = {
            "iva_percent": services.current_iva(),
            "products": products,
            "options": MenuOption.objects.filter(active=True),
        }
        return Response(MenuSerializer(menu).data)


@extend_schema_view(
    list=extend_schema(summary="List products with their costs"),
    retrieve=extend_schema(summary="Retrieve a product with its costs"),
    create=extend_schema(summary="Create a product"),
    partial_update=extend_schema(summary="Update a product"),
)
class SaleProductViewSet(
    BaseListMixin,
    EnvelopeMixin,
    _CostingMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[SaleProduct],
):
    """No delete: a product is deactivated."""

    serializer_class = SaleProductSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    search_fields = ["name__fold"]
    filter_fields = {
        "name": "text",
        "category": "choice",
        "available": "boolean",
        "active": "boolean",
    }
    ordering_fields = ["name", "category", "price"]
    nullable_ordering = ["price"]
    ordering = ["name"]
    permission_map = {**_MASTER_DATA, "preview": _COSTS, "publish": _PUBLISH}

    def get_queryset(self) -> QuerySet[SaleProduct]:
        return services.with_price()

    @extend_schema(
        summary="Cost and price of a product being typed; stores nothing",
        request=PreviewSerializer,
        responses=PreviewResultSerializer,
    )
    @action(detail=False, methods=["post"])
    def preview(self, request: Request) -> Response:
        body = PreviewSerializer(data=request.data, context=self.get_serializer_context())
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        rows = data.pop("cost_lines", [])
        product = SaleProduct(**data)
        product.pk = None
        lines = [CostLine(**row) for row in rows]
        params = services.in_force()
        computed: dict[str, object] | None = None
        if params is not None:
            computed = services.computed(services.profile_of(product, lines), params)
        return Response({"computed": computed})

    @extend_schema(
        summary="Make the computed price the menu price",
        request=PublishSerializer,
        responses=SaleProductSerializer,
    )
    @action(detail=True, methods=["post"])
    def publish(self, request: Request, pk: str) -> Response:
        product = self.get_object()
        body = PublishSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        services.publish(product.pk, body.validated_data["price"], request.user)  # type: ignore[arg-type]
        return Response(self.get_serializer(self.get_queryset().get(pk=product.pk)).data)


@extend_schema_view(
    list=extend_schema(summary="List expense types"),
    retrieve=extend_schema(summary="Retrieve an expense type"),
)
class ExpenseTypeViewSet(
    EnvelopeMixin,
    _CostingMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[ExpenseType],
):
    queryset = ExpenseType.objects.all()
    serializer_class = ExpenseTypeSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    filterset_fields = ["active"]
    search_fields = ["name"]
    permission_map = _MASTER_DATA


@extend_schema_view(
    list=extend_schema(summary="List sizes and extras with their costs"),
    retrieve=extend_schema(summary="Retrieve a size or extra"),
)
class MenuOptionViewSet(
    EnvelopeMixin,
    _CostingMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[MenuOption],
):
    queryset = MenuOption.objects.all()
    serializer_class = MenuOptionSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    filterset_fields = ["category", "active"]
    permission_map = _MASTER_DATA


class ParameterViewSet(EnvelopeMixin, _CostingMixin, viewsets.GenericViewSet[ParameterValue]):
    """The calculation base table. A change is a new row; history is kept."""

    queryset = ParameterValue.objects.all()
    filterset_fields = ["key", "source"]
    permission_map = {"list": _COSTS, "create": _MANAGE, "history": _COSTS}

    def get_serializer_class(self) -> type[BaseSerializer[Any]]:
        return ParameterValueSerializer

    @extend_schema(
        summary="Every parameter as it stands today", responses=ParameterSerializer(many=True)
    )
    def list(self, request: Request) -> Response:
        rows = services.parameters()
        page = self.paginate_queryset(rows)
        return self.get_paginated_response(ParameterSerializer(page, many=True).data)

    @extend_schema(
        summary="Add a value, from today or a later day", responses={201: ParameterValueSerializer}
    )
    def create(self, request: Request) -> Response:
        body = ParameterValueSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        body.save(actor=request.user)
        return Response(body.data, status=201)

    @extend_schema(summary="Every value ever set", responses=ParameterValueSerializer(many=True))
    @action(detail=False)
    def history(self, request: Request) -> Response:
        page = self.paginate_queryset(self.filter_queryset(self.get_queryset()))
        return self.get_paginated_response(ParameterValueSerializer(page, many=True).data)


@extend_schema_view(
    list=extend_schema(summary="List registered orders"),
    retrieve=extend_schema(summary="Retrieve a registered order"),
)
class OrderViewSet(
    BaseListMixin,
    EnvelopeMixin,
    RequiresPermissionMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    IdempotentCreateMixin,
    viewsets.GenericViewSet[Order],
):
    """No update and no delete: an order is a record of what was sold. A wrong one is voided."""

    search_fields = ["folio__fold", "customer_name__fold"]
    filter_fields = {
        "business_date": "day",
        "customer_name": "text",
        "order_type": "choice",
        "payment_method": "choice",
        "voided": "boolean",
    }
    ordering_fields = ["occurred_at", "customer_name", "total"]
    ordering = ["-occurred_at"]
    permission_map = {
        "list": _ORDER,
        "retrieve": _ORDER,
        "create": _ORDER,
        "costs": _COSTS,
        "void": _VOID,
    }

    def get_queryset(self) -> QuerySet[Order]:
        return services.orders()

    def get_serializer_class(self) -> type[BaseSerializer[Any]]:
        return OrderCreateSerializer if self.action == "create" else OrderSerializer

    @extend_schema(
        summary="Void an order; its figures stay as sold",
        parameters=[IDEMPOTENCY_KEY],
        request=VoidRequestSerializer,
        responses={200: OrderSerializer},
    )
    @action(detail=True, methods=["post"])
    def void(self, request: Request, pk: str) -> Response:
        return idempotent(request, partial(self._void, request))

    def _void(self, request: Request) -> Response:
        body = VoidRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        order = services.void_order(
            self.get_object(), reason=body.validated_data["note"], actor=cast(User, request.user)
        )
        return Response(OrderSerializer(order).data)

    @extend_schema(summary="What each line cost when it was sold", responses=OrderCostsSerializer)
    @action(detail=True)
    def costs(self, request: Request, pk: str) -> Response:
        lines = self.get_object().lines.select_related("cost")
        rows = [
            {
                "name": line.name,
                "quantity": line.quantity,
                "unit_price": line.unit_price,
                "breakdown": line.cost.breakdown if hasattr(line, "cost") else None,
            }
            for line in lines
        ]
        return Response(OrderCostsSerializer({"lines": rows}).data)
