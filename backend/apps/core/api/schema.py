"""Teach drf-spectacular about the response envelope.

``EnvelopeMixin`` wraps every response body at runtime. Without this module the
generated OpenAPI contract would describe the *unwrapped* body, and the
TypeScript client would be confidently wrong: it would type
``ingredients_retrieve`` as returning an ``Ingredient`` when it actually
returns ``{success, data: Ingredient, error, meta}``.

Doing it here rather than with an ``@extend_schema(responses=...)`` on every
view is deliberate. A per-view declaration is something a future endpoint can
forget, and forgetting it produces a contract that lies rather than a build
that fails.

Paginated responses are already enveloped by
:class:`~apps.core.api.pagination.DefaultPagination`, so they are detected and
left alone instead of being wrapped twice.
"""

from __future__ import annotations

from typing import Any

from drf_spectacular.openapi import AutoSchema

from apps.core.api.envelope import envelope_schema, is_enveloped

__all__ = ["EnvelopeAutoSchema"]


class EnvelopeAutoSchema(AutoSchema):
    """An AutoSchema that describes what the API actually returns."""

    def _get_response_for_code(
        self,
        serializer: Any,
        status_code: str | int,
        media_types: list[str] | None = None,
        direction: str = "response",
    ) -> dict[str, Any]:
        response: dict[str, Any] = super()._get_response_for_code(
            serializer, status_code, media_types, direction
        )

        # 204 and anything else without a body stays as it is.
        content = response.get("content")
        if not isinstance(content, dict):
            return response

        if self._pagination_already_enveloped(serializer):
            return response

        for media_type, media in content.items():
            schema = media.get("schema")
            if not isinstance(schema, dict):
                continue
            if is_enveloped(schema):
                continue
            content[media_type] = {**media, "schema": envelope_schema(schema)}

        return response

    def _pagination_already_enveloped(self, serializer: Any) -> bool:
        """True when DefaultPagination has already wrapped this response.

        Checking the view rather than the schema, because by this point a
        paginated body has been hoisted into a component and arrives here as a
        bare ``$ref`` -- so inspecting its properties finds nothing and the
        response gets wrapped a second time, burying the array at ``data.data``.
        That is a bug this project shipped once; the contract tests now assert
        against it.
        """
        try:
            if not self._is_list_view(serializer):
                return False
        except Exception:  # pragma: no cover - defensive against API drift
            return False

        paginator = self._get_paginator()
        return paginator is not None and hasattr(paginator, "get_paginated_response_schema")
