"""Pagination inside the response envelope.

Every list endpoint is paginated. An unbounded list query is a production
incident waiting for the season when the data finally gets big enough.
"""

from __future__ import annotations

from collections import OrderedDict
from typing import Any

from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.core.api.envelope import ENVELOPE_ERROR_SCHEMA, success
from apps.core.correlation import get_correlation_id

__all__ = ["DefaultPagination"]


class DefaultPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 200

    def get_paginated_response(self, data: Any) -> Response:
        # DRF only calls this after paginate_queryset has set both, but the
        # declared types are Optional. Assert rather than silently coerce: if
        # either is ever None, the meta block would be wrong, not merely
        # untyped.
        page = self.page
        request = self.request
        if page is None or request is None:  # pragma: no cover - DRF invariant
            raise RuntimeError("get_paginated_response called before paginate_queryset.")

        return Response(
            success(
                data,
                meta={
                    "correlation_id": get_correlation_id(),
                    "total": page.paginator.count,
                    "page": page.number,
                    "pages": page.paginator.num_pages,
                    "page_size": self.get_page_size(request) or self.page_size,
                    "next": self.get_next_link(),
                    "previous": self.get_previous_link(),
                },
            )
        )

    def get_paginated_response_schema(self, schema: dict[str, Any]) -> dict[str, Any]:
        """Teach drf-spectacular the envelope, so the TS client types match."""
        return {
            "type": "object",
            "required": ["success", "data", "error", "meta"],
            "properties": OrderedDict(
                [
                    ("success", {"type": "boolean", "example": True}),
                    ("data", schema),
                    ("error", ENVELOPE_ERROR_SCHEMA),
                    (
                        "meta",
                        {
                            "type": "object",
                            "properties": {
                                "correlation_id": {"type": "string"},
                                "total": {"type": "integer", "example": 137},
                                "page": {"type": "integer", "example": 1},
                                "pages": {"type": "integer", "example": 3},
                                "page_size": {"type": "integer", "example": 50},
                                "next": {"type": "string", "nullable": True},
                                "previous": {"type": "string", "nullable": True},
                            },
                        },
                    ),
                ]
            ),
        }
