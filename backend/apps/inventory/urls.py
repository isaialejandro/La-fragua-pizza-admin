"""Inventory routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.inventory.views import StockLotViewSet

router = DefaultRouter()
router.register("stock-lots", StockLotViewSet, basename="stocklot")

urlpatterns = [
    path("", include(router.urls)),
]
