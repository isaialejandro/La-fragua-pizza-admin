"""Sales routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.sales.views import (
    ExpenseTypeViewSet,
    MenuOptionViewSet,
    MenuView,
    OrderViewSet,
    ParameterViewSet,
    SaleProductViewSet,
)

router = DefaultRouter()
router.register("costing/products", SaleProductViewSet, basename="saleproduct")
router.register("costing/expense-types", ExpenseTypeViewSet, basename="expensetype")
router.register("costing/options", MenuOptionViewSet, basename="menuoption")
router.register("costing/parameters", ParameterViewSet, basename="parameter")
router.register("orders", OrderViewSet, basename="order")

urlpatterns = [
    path("menu/", MenuView.as_view(), name="menu"),
    path("", include(router.urls)),
]
