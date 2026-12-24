"""Shared model bases and the configuration tables.

The abstract bases here encode the Phase 0 decisions. They exist in Slice 0
even though their main consumers arrive in later slices, because adding them
afterwards means a data migration over live operational rows.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator
from django.db import models
from django.utils.translation import gettext_lazy as _

from apps.core.business_date import current_business_date


class TimeStampedModel(models.Model):
    """Creation and modification stamps. Never user-settable."""

    created_at = models.DateTimeField(_("created at"), auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        abstract = True


class UuidPrimaryKeyModel(models.Model):
    """A client-mintable primary key.

    Anything a device can create while offline needs an identity that does not
    come from a Postgres sequence, or two devices inevitably mint the same one.
    The client supplies the UUID; the default is only a convenience for rows
    created server-side.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class OperationalModel(TimeStampedModel):
    """A row describing something that happened in the business.

    Carries the business date, the dual timestamps and the correlation id that
    groups one logical action -- a batch close, a count submission -- into a
    readable unit.
    """

    business_date = models.DateField(
        _("business date"),
        default=current_business_date,
        db_index=True,
        help_text=_("Trading day this belongs to, which is not always the calendar day."),
    )
    occurred_at = models.DateTimeField(
        _("occurred at"),
        help_text=_("When this happened in the world, which may precede when it was recorded."),
    )
    correlation_id = models.UUIDField(
        _("correlation id"),
        default=uuid.uuid4,
        db_index=True,
        help_text=_("Groups every row written by one logical action."),
    )

    class Meta:
        abstract = True


class Setting(models.Model):
    """Single-row runtime configuration.

    Values that an owner may reasonably want to change without a deploy. Things
    that must never change at runtime stay in Django settings.
    """

    class DepleteOn(models.TextChoices):
        ORDER_CLOSE = "order_close", _("When the order closes")
        ORDER_CREATE = "order_create", _("When the order is created")

    singleton_id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)

    business_day_cutover_hour = models.PositiveSmallIntegerField(
        _("business day cutover hour"),
        default=5,
        validators=[MaxValueValidator(23)],
        help_text=_("Local hour at which the trading day rolls over."),
    )
    due_soon_days = models.PositiveSmallIntegerField(
        _("due soon days"),
        default=3,
        help_text=_("How many days ahead a use-by date counts as due soon."),
    )
    default_hold_limit_minutes = models.PositiveSmallIntegerField(
        _("default hold limit (minutes)"),
        default=120,
        help_text=_("How long prepared product may be held before it is waste."),
    )
    date_mark_max_days = models.PositiveSmallIntegerField(
        _("date mark maximum days"),
        default=7,
        help_text=_("Longest shelf life a date mark may be given."),
    )
    allow_negative_with_warning = models.BooleanField(
        _("allow negative aggregate stock with a warning"),
        default=True,
        help_text=_(
            "Lots never go negative. With this on, the aggregate may, via a "
            "flagged shortfall movement, so a sale is never blocked at the till."
        ),
    )
    deplete_on = models.CharField(
        _("deplete stock on"),
        max_length=20,
        choices=DepleteOn.choices,
        default=DepleteOn.ORDER_CLOSE,
    )

    updated_at = models.DateTimeField(_("updated at"), auto_now=True)

    class Meta:
        verbose_name = _("setting")
        verbose_name_plural = _("settings")
        constraints = [
            models.CheckConstraint(
                condition=models.Q(singleton_id=1),
                name="core_setting_is_singleton",
            ),
        ]

    def __str__(self) -> str:
        return "Settings"

    def save(self, *args: object, **kwargs: object) -> None:
        self.singleton_id = 1
        super().save(*args, **kwargs)  # type: ignore[arg-type]

    def delete(self, *args: object, **kwargs: object) -> tuple[int, dict[str, int]]:
        raise RuntimeError("The Setting singleton must not be deleted.")

    @classmethod
    def load(cls) -> Setting:
        """The singleton, created with defaults on first access."""
        obj, _created = cls.objects.get_or_create(singleton_id=1)
        return obj


class SystemPermission(models.Model):
    """Permission holder for system-wide actions that own no table.

    ``managed = False`` and no ``default_permissions``: Django creates the
    permission rows and the content type, but never a database table. This is
    how a permission like "trigger the infrastructure off-switch" gets a
    codename without inventing a model to hang it on.
    """

    class Meta:
        managed = False
        default_permissions = ()
        verbose_name = _("system permission")
        permissions = [
            ("manage_settings", _("Can change runtime settings")),
            ("manage_integrations", _("Can configure integrations")),
            ("trigger_infra_switch", _("Can start and stop the infrastructure")),
        ]

    def __str__(self) -> str:
        return "System permissions"


class DayExclusion(models.Model):
    """A business date on which the shop did not trade.

    A seasonal operation's history has gaps by design. Recording them
    explicitly is what stops a closed Tuesday from reading as a catastrophic
    sales day in a year-over-year comparison.
    """

    business_date = models.DateField(_("business date"), unique=True)
    reason = models.CharField(_("reason"), max_length=200)
    created_at = models.DateTimeField(_("created at"), auto_now_add=True)

    class Meta:
        verbose_name = _("day exclusion")
        verbose_name_plural = _("day exclusions")
        ordering = ["-business_date"]

    def __str__(self) -> str:
        return f"{self.business_date}: {self.reason}"


class IdempotencyKey(models.Model):
    """A mutating request that has already been applied.

    The guarantee is a database unique constraint, not a cache entry. A tablet
    can be offline for hours, so a 60-second TTL -- which is what every
    off-the-shelf Django package offers -- would let a replayed order through.

    The row is inserted in the same transaction as the business write, so an
    ``IntegrityError`` on insert means "already done": return the stored
    response rather than an error.
    """

    device_id = models.CharField(
        _("device id"),
        max_length=64,
        help_text=_("Opaque per-device identifier supplied by the client."),
    )
    key = models.CharField(
        _("idempotency key"),
        max_length=255,
        help_text=_("Client-generated, unique per logical operation per device."),
    )
    endpoint = models.CharField(_("endpoint"), max_length=255)
    request_fingerprint = models.CharField(
        _("request fingerprint"),
        max_length=64,
        help_text=_("SHA-256 of the request body, to detect key reuse with different data."),
    )
    response_status = models.PositiveSmallIntegerField(_("response status"))
    response_body = models.JSONField(_("response body"), default=dict)

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="idempotency_keys",
    )
    created_at = models.DateTimeField(_("created at"), auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = _("idempotency key")
        verbose_name_plural = _("idempotency keys")
        constraints = [
            models.UniqueConstraint(
                fields=["device_id", "key"],
                name="core_idempotencykey_unique_per_device",
            ),
        ]
        indexes = [
            models.Index(fields=["created_at"], name="core_idemkey_created_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.device_id}:{self.key}"
