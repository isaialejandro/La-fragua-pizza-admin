"""The business date.

A restaurant day is not a calendar day. A ticket rung at 01:30 belongs to the
previous night's trade, and every report, count and reconciliation has to agree
about that or the numbers never tie out.

So operational rows carry an explicit ``business_date`` column rather than
deriving one from a timestamp at query time. Retrofitting that is miserable,
which is why it is a Phase 0 decision.

Alongside it, two timestamps, because they answer different questions:

``occurred_at``
    When the thing happened in the world. A worker logging yesterday's waste
    this morning sets this to yesterday.
``created_at``
    When the row was recorded. Never user-settable.
"""

from __future__ import annotations

import datetime as dt

from django.conf import settings
from django.utils import timezone

__all__ = ["business_date_for", "current_business_date"]


def business_date_for(moment: dt.datetime, cutover_hour: int | None = None) -> dt.date:
    """The business date that ``moment`` falls within.

    Args:
        moment: An aware datetime. A naive one is interpreted in the project
            timezone rather than rejected, because Django hands naive values
            through when ``USE_TZ`` is briefly off in a management command.
        cutover_hour: Local hour at which the business day rolls over. Defaults
            to the owner-editable ``Setting`` row, and to
            ``settings.BUSINESS_DAY_CUTOVER_HOUR`` when no row exists yet.
            Passing it explicitly avoids the database read.

    Returns:
        The date to stamp on an operational row.

    Example:
        With a cutover of 5, a sale at 2026-12-07 01:30 local time belongs to
        business date 2026-12-06.
    """
    hour = _resolve_cutover_hour(cutover_hour)

    if timezone.is_naive(moment):
        moment = timezone.make_aware(moment)

    local = timezone.localtime(moment)
    return (local - dt.timedelta(hours=hour)).date()


def current_business_date(cutover_hour: int | None = None) -> dt.date:
    """The business date right now."""
    return business_date_for(timezone.now(), cutover_hour)


def _resolve_cutover_hour(cutover_hour: int | None) -> int:
    hour = cutover_hour if cutover_hour is not None else _configured_cutover_hour()
    if not 0 <= hour <= 23:
        raise ValueError(f"Cutover hour must be in 0..23, got {hour!r}.")
    return hour


def _configured_cutover_hour() -> int:
    """The hour currently in force: the ``Setting`` row, else the deploy default.

    Read every time and never cached. The point of the row is that an owner
    changes it in the admin and the next row written obeys it; a per-process
    cache would apply the change on one worker at a time.

    Imported here rather than at module scope because ``apps.core.models``
    imports this module for the ``business_date`` field default.
    """
    from apps.core.models import Setting

    stored: int | None = Setting.objects.values_list("business_day_cutover_hour", flat=True).first()
    if stored is None:
        return int(settings.BUSINESS_DAY_CUTOVER_HOUR)
    return stored
