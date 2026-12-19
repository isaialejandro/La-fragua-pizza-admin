"""Account routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import path

from apps.accounts.views import CsrfView, MeView

urlpatterns = [
    path("csrf/", CsrfView.as_view(), name="csrf"),
    path("me/", MeView.as_view(), name="me"),
]
