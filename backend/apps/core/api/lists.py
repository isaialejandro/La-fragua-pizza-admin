"""What every large list shares: indexed search and a stable, bounded order.

See docs/adr/0015-one-base-for-every-list.md.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from django.db.models import Case, CharField, F, Lookup, Q, QuerySet, TextField, Value, When
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.exceptions import ValidationError
from rest_framework.filters import BaseFilterBackend, OrderingFilter, SearchFilter
from rest_framework.request import Request

from apps.core.business_date import current_business_date

__all__ = ["MAX_SORT_COLUMNS", "MIN_SEARCH_LENGTH", "BaseListMixin"]

#: Shorter than a trigram cannot use the index.
MIN_SEARCH_LENGTH = 3
MAX_SORT_COLUMNS = 3
MAX_FILTERS = 20
MAX_VALUES = 100

_OPERATORS = {
    "text": ("contains", "eq", "empty"),
    "record": ("in", "not_in"),
    "choice": ("in", "not_in"),
    "quantity": ("eq", "range"),
    "date": ("range", "preset"),
    "day": ("range", "preset"),
    "boolean": ("is",),
}


@CharField.register_lookup
@TextField.register_lookup
class Fold(Lookup):  # type: ignore[type-arg]  # not subscriptable at runtime
    """``name__fold="pen"`` finds "Jalapeño". Matches the trigram index expression."""

    lookup_name = "fold"
    prepare_rhs = False

    def as_sql(self, compiler: Any, connection: Any) -> tuple[str, list[Any]]:
        lhs, params = self.process_lhs(compiler, connection)
        # The person's % and _ are letters, not wildcards.
        term = str(self.rhs).replace("\\", "\\\\").replace("%", r"\%").replace("_", r"\_")
        sql = f"lower(f_unaccent({lhs})) LIKE '%%' || lower(f_unaccent(%s)) || '%%'"
        return sql, [*params, term]


class PhraseSearchFilter(SearchFilter):
    """One phrase, not one condition per word, and nothing shorter than the minimum."""

    def get_search_terms(self, request: Request) -> list[str]:
        phrase = request.query_params.get(self.search_param, "").replace("\x00", "").strip()
        return [phrase] if len(phrase) >= MIN_SEARCH_LENGTH else []


class StableOrderingFilter(OrderingFilter):
    """Ties broken by primary key, so no row repeats or vanishes between pages."""

    def get_ordering(self, request: Request, queryset: Any, view: Any) -> list[Any]:
        ordering = super().get_ordering(request, queryset, view) or []
        # PostgreSQL puts blanks first when descending; a view names the columns that have them.
        blanks = {f"-{name}" for name in getattr(view, "nullable_ordering", ())}
        return [
            *(
                F(name[1:]).desc(nulls_last=True) if name in blanks else name
                for name in list(ordering)[:MAX_SORT_COLUMNS]
            ),
            "pk",
        ]


def _dates(preset: str, today: date) -> tuple[date, date]:
    starts = {
        "today": today,
        "this_week": today - timedelta(days=today.weekday()),
        "this_month": today.replace(day=1),
        "last_30_days": today - timedelta(days=29),
    }
    return starts[preset], today


def _quantity(text: str) -> Case:
    """Typed in kg, L or pieces; stored in g, ml or pieces."""
    number = Decimal(text)
    if not number.is_finite() or number.adjusted() > 9:
        raise ValueError(text)
    return Case(When(base_unit="each", then=Value(number)), default=Value(number * 1000))


def _bounds(path: str, value: str, parse: Any) -> Q:
    low, high = value.split(",")
    if not low and not high:
        raise ValueError(value)
    query = Q()
    if low:
        query &= Q(**{f"{path}__gte": parse(low)})
    if high:
        query &= Q(**{f"{path}__lte": parse(high)})
    return query


def _condition(name: str, kind: str, operator: str, value: str) -> Q:
    """One allow-listed condition. ``ValueError`` and ``KeyError`` mean a bad value."""
    if operator not in _OPERATORS[kind]:
        raise ValueError(operator)
    if kind == "text":
        if operator == "empty":
            return Q(**{f"{name}__isnull": True}) | Q(**{name: ""})
        if not value:
            raise ValueError(name)
        return Q(**{f"{name}__{'fold' if operator == 'contains' else 'iexact'}": value})
    if kind in ("record", "choice"):
        values = value.split(",")
        if not value or len(values) > MAX_VALUES:
            raise ValueError(value)
        parsed = [int(v) for v in values] if kind == "record" else values
        query = Q(**{f"{name}__in": parsed})
        return ~query if operator == "not_in" else query
    if kind == "quantity":
        if operator == "eq":
            return Q(**{name: _quantity(value)})
        return _bounds(name, value, _quantity)
    if kind == "date":
        if operator == "preset":
            first, last = _dates(value, timezone.localdate())
            return Q(**{f"{name}__date__range": (first, last)})
        return _bounds(f"{name}__date", value, date.fromisoformat)
    if kind == "day":
        # A trading day, already a date: at 01:00 "today" is still last night's.
        if operator == "preset":
            return Q(**{f"{name}__range": _dates(value, current_business_date())})
        return _bounds(name, value, date.fromisoformat)
    return Q(**{name: {"true": True, "false": False}[value]})


class ListFilter(BaseFilterBackend):
    """``?filter=field:operator:value``, repeated. A view lists what may be filtered."""

    def filter_queryset(
        self, request: Request, queryset: QuerySet[Any], view: Any
    ) -> QuerySet[Any]:
        fields: dict[str, str] = getattr(view, "filter_fields", {})
        conditions = request.query_params.getlist("filter")
        try:
            if len(conditions) > MAX_FILTERS:
                raise ValueError(len(conditions))
            for condition in conditions:
                name, operator, value = condition.replace("\x00", "").split(":", 2)
                queryset = queryset.filter(_condition(name, fields[name], operator, value))
        except (KeyError, ValueError, InvalidOperation) as error:
            raise ValidationError({"filter": [_("That filter is not valid.")]}) from error
        return queryset

    def get_schema_operation_parameters(self, view: Any) -> list[dict[str, Any]]:
        return [
            {
                "name": "filter",
                "in": "query",
                "required": False,
                "description": "field:operator:value, repeated; all must match.",
                "schema": {"type": "array", "items": {"type": "string"}},
                "style": "form",
                "explode": True,
            }
        ]


class BaseListMixin:
    """A list declares ``filter_fields``, ``search_fields`` (``x__fold``) and
    ``ordering_fields``; paging comes from the default pagination."""

    filter_backends: Any = [
        DjangoFilterBackend,
        ListFilter,
        PhraseSearchFilter,
        StableOrderingFilter,
    ]
    ordering = ["name_es"]
