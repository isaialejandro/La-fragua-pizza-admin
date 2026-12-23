"""Catalog routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.catalog.views import (
    BrandViewSet,
    CategoryViewSet,
    IngredientViewSet,
    PurchasePackageViewSet,
)

router = DefaultRouter()
router.register("brands", BrandViewSet, basename="brand")
router.register("categories", CategoryViewSet, basename="category")
router.register("ingredients", IngredientViewSet, basename="ingredient")
router.register("purchase-packages", PurchasePackageViewSet, basename="purchasepackage")

urlpatterns = [
    path("", include(router.urls)),
]
