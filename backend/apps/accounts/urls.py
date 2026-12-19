"""Account routes, mounted at /api/v1/ by :mod:`config.urls`."""

from django.urls import path

from apps.accounts.views import MeView

urlpatterns = [
    path("me/", MeView.as_view(), name="me"),
]
