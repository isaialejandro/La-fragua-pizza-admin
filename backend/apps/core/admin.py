"""Core admin: the settings singleton, trading-day exclusions, idempotency keys."""

from __future__ import annotations

from typing import Any

from django.contrib import admin
from django.http import HttpRequest
from unfold.admin import ModelAdmin

from apps.core.models import DayExclusion, IdempotencyKey, Setting


@admin.register(Setting)
class SettingAdmin(ModelAdmin):
    """One row, edited in place. Adding or deleting is disabled."""

    list_display = ["__str__", "business_day_cutover_hour", "deplete_on", "updated_at"]

    def has_add_permission(self, request: HttpRequest) -> bool:
        return not Setting.objects.exists()

    def has_delete_permission(self, request: HttpRequest, obj: Any = None) -> bool:
        return False


@admin.register(DayExclusion)
class DayExclusionAdmin(ModelAdmin):
    list_display = ["business_date", "reason", "created_at"]
    search_fields = ["reason"]
    date_hierarchy = "business_date"


@admin.register(IdempotencyKey)
class IdempotencyKeyAdmin(ModelAdmin):
    """Read-only. These rows are evidence, not configuration."""

    list_display = ["device_id", "key", "endpoint", "response_status", "created_at"]
    list_filter = ["response_status", "endpoint"]
    search_fields = ["device_id", "key", "endpoint"]
    date_hierarchy = "created_at"

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(self, request: HttpRequest, obj: Any = None) -> bool:
        return False

    def get_queryset(self, request: HttpRequest) -> Any:
        return super().get_queryset(request).select_related("user")
