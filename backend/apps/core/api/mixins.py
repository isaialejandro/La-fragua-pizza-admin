"""View mixins."""

from __future__ import annotations

from typing import Any

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from apps.core.api.envelope import success
from apps.core.correlation import get_correlation_id

__all__ = ["EnvelopeMixin"]

_ENVELOPE_KEYS = frozenset({"success", "data", "error", "meta"})


class EnvelopeMixin:
    """Wrap every response body in the project envelope.

    Paginated list responses and error responses are already enveloped by
    :class:`~apps.core.api.pagination.DefaultPagination` and the exception
    handler, so they pass through untouched. Everything else -- retrieve,
    create, update -- gets wrapped here, which is what keeps the generated
    TypeScript client's response type uniform.
    """

    def finalize_response(
        self, request: Request, response: Response, *args: Any, **kwargs: Any
    ) -> Response:
        # A 204 has no body: wrapping one sends bytes that break the next response.
        if (
            isinstance(response, Response)
            and response.status_code != status.HTTP_204_NO_CONTENT
            and not self._is_enveloped(response.data)
        ):
            response.data = success(
                response.data,
                meta={"correlation_id": get_correlation_id()},
            )
        finalized: Response = super().finalize_response(  # type: ignore[misc]
            request, response, *args, **kwargs
        )
        return finalized

    @staticmethod
    def _is_enveloped(data: Any) -> bool:
        return isinstance(data, dict) and _ENVELOPE_KEYS.issubset(data.keys())
