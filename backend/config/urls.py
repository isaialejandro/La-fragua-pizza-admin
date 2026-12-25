"""Root URL configuration.

The API is versioned under /api/v1/. The OpenAPI contract served here is the
single source of truth for the generated TypeScript client.
"""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

from apps.core.views import healthz, readyz

urlpatterns = [
    # Liveness and readiness. Unauthenticated by design -- the container
    # healthcheck and the deploy health gate both call them.
    path("healthz/", healthz, name="healthz"),
    path("readyz/", readyz, name="readyz"),
    # Not a literal path: see DJANGO_ADMIN_PATH in config.settings.base.
    path(settings.DJANGO_ADMIN_PATH, admin.site.urls),
    # Session-cookie auth for the SPA.
    path("_allauth/", include("allauth.headless.urls")),
    # OpenAPI contract.
    path("api/v1/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.inventory.urls")),
    path("api/v1/", include("apps.sales.urls")),
]

if settings.DEBUG:
    urlpatterns += [
        path(
            "api/v1/docs/",
            SpectacularSwaggerView.as_view(url_name="schema"),
            name="swagger-ui",
        ),
        path(
            "api/v1/redoc/",
            SpectacularRedocView.as_view(url_name="schema"),
            name="redoc",
        ),
    ]
