"""Inventory routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.inventory.views import (
    ReceiptViewSet,
    StockCountViewSet,
    StockLotViewSet,
    StockMovementViewSet,
    StockViewSet,
    WasteViewSet,
)

router = DefaultRouter()
router.register("stock-lots", StockLotViewSet, basename="stocklot")
router.register("stock-movements", StockMovementViewSet, basename="stockmovement")
router.register("stock", StockViewSet, basename="stock")
router.register("receipts", ReceiptViewSet, basename="receipt")
router.register("waste", WasteViewSet, basename="waste")
router.register("stock-counts", StockCountViewSet, basename="stockcount")

urlpatterns = [
    path("", include(router.urls)),
]
