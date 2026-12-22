"""Accounts.

Permissions are the atom; roles are editable bundles of them (Django Groups).
A new user gets nothing -- not a default role, not read-only access. Access is
granted deliberately or not at all.
"""

from __future__ import annotations

from typing import ClassVar

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin
from django.core.validators import RegexValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.accounts.managers import UserManager

#: Letters, digits and ``. _ -``. No spaces and no ``@``: a username that
#: looks like an email address makes "which one is this field?" a daily
#: question, and allauth resolves either against the same login form.
USERNAME_RE = r"^[\w.-]+\Z"

#: Referenced by ``ACCOUNT_USERNAME_VALIDATORS`` as well as by the field, so
#: allauth's signup form and ``create_user`` refuse the same strings.
USERNAME_VALIDATORS = [
    RegexValidator(USERNAME_RE, _("Letters, digits and . _ - only. No spaces, no @."))
]


class User(AbstractBaseUser, PermissionsMixin):
    """A staff member.

    Signs in with a **username**. The email address is mandatory all the same:
    it is the only channel a forgotten password can travel over, so an account
    without one cannot be recovered.
    """

    username = models.CharField(
        _("username"),
        max_length=150,
        unique=True,
        validators=USERNAME_VALIDATORS,
        help_text=_("What this person types to sign in. 150 characters or fewer."),
    )
    email = models.EmailField(
        _("email address"),
        max_length=254,
        unique=True,
        help_text=_(
            "Where a password-reset link is sent. Required: without it there is no way back in."
        ),
    )
    full_name = models.CharField(_("full name"), max_length=150, blank=True)

    is_active = models.BooleanField(
        _("active"),
        default=True,
        help_text=_("Soft-revoke access by clearing this. Never delete a user who has acted."),
    )
    is_staff = models.BooleanField(
        _("admin site access"),
        default=False,
        help_text=_("Whether this user may sign in to the Django admin."),
    )
    date_joined = models.DateTimeField(_("date joined"), default=timezone.now)

    # The interface language, stored on the row rather than in the browser so
    # it follows the person to the tablet at the counter. Content language is
    # a separate thing entirely (ADR-0003): a record may hold both es and en.
    language = models.CharField(
        _("interface language"),
        max_length=5,
        choices=settings.LANGUAGES,
        default="es",
        # db_default as well as default: the DEFAULT stays in the database
        # instead of being dropped after the ADD COLUMN, so the previous
        # image -- which does not know this column -- can still INSERT a user
        # while a release is half-deployed (ADR-0005, expand/contract).
        db_default="es",
        help_text=_("Which language the app is shown in. Does not affect stored content."),
    )

    objects = UserManager()

    USERNAME_FIELD = "username"
    # What `createsuperuser` asks for beyond the username and password.
    REQUIRED_FIELDS: ClassVar[list[str]] = ["email"]
    EMAIL_FIELD = "email"

    class Meta:
        verbose_name = _("user")
        verbose_name_plural = _("users")
        ordering = ["username"]
        constraints = [
            # Case-insensitive uniqueness on top of the column's own unique
            # index: "Ana" and "ana" are the same person trying to sign in,
            # and only one of them would ever match.
            models.UniqueConstraint(Lower("username"), name="user_username_ci_unique"),
            models.UniqueConstraint(Lower("email"), name="user_email_ci_unique"),
        ]
        permissions = [
            ("manage_users", _("Can create, edit and deactivate users")),
            ("manage_roles", _("Can create roles and change their permissions")),
            ("view_audit_log", _("Can view the audit log")),
        ]

    def __str__(self) -> str:
        return self.full_name or self.username

    def get_full_name(self) -> str:
        return self.full_name or self.username

    def get_short_name(self) -> str:
        return self.full_name.split(" ")[0] if self.full_name else self.username

    def save(self, *args: object, **kwargs: object) -> None:
        self.email = self.__class__.objects.normalize_email(self.email)
        super().save(*args, **kwargs)  # type: ignore[arg-type]
