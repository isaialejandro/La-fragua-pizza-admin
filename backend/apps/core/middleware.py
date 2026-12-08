"""Request middleware."""

from __future__ import annotations

from collections.abc import Callable

from django.http import HttpRequest, HttpResponse

from apps.core import correlation

__all__ = ["CorrelationIdMiddleware"]

HEADER = "X-Correlation-ID"
_MAX_LENGTH = 64


class CorrelationIdMiddleware:
    """Give every request a correlation id and echo it back.

    An inbound ``X-Correlation-ID`` is honoured so a client can tie its own
    retry attempts together, but it is length-capped and stripped of anything
    that could corrupt a log line.
    """

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        incoming = request.headers.get(HEADER, "")
        value = _sanitize(incoming) or correlation.new_correlation_id()

        token = correlation.bind_correlation_id(value)
        try:
            response = self.get_response(request)
        finally:
            correlation.reset(token)

        response[HEADER] = value
        return response


def _sanitize(value: str) -> str:
    """Keep only printable, non-whitespace ASCII, capped in length."""
    cleaned = "".join(ch for ch in value.strip() if ch.isascii() and ch.isprintable())
    cleaned = cleaned.replace(" ", "")
    return cleaned[:_MAX_LENGTH]
