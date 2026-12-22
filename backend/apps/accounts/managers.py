"""User manager.

The username is the login identifier and the email address is mandatory
alongside it -- the stock ``UserManager`` treats email as optional, which
would let an unrecoverable account exist. Replaced rather than patched.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from django.contrib.auth.models import BaseUserManager
from django.utils.translation import gettext_lazy as _

if TYPE_CHECKING:
    from apps.accounts.models import User

__all__ = ["UserManager"]


class UserManager(BaseUserManager["User"]):
    use_in_migrations = True

    def create_user(
        self,
        username: str,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ) -> User:
        """Create an ordinary user, who starts with no permissions at all."""
        if not username:
            raise ValueError(_("A username is required."))
        # Not merely a field-level `blank=False`: an account with no address
        # can never be recovered, and the only moment to refuse one is here.
        if not email:
            raise ValueError(_("An email address is required."))

        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)

        user = self.model(username=username, email=self.normalize_email(email), **extra_fields)
        user.set_password(password)
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        username: str,
        email: str,
        password: str | None = None,
        **extra_fields: Any,
    ) -> User:
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError(_("A superuser must have is_staff=True."))
        if extra_fields.get("is_superuser") is not True:
            raise ValueError(_("A superuser must have is_superuser=True."))

        return self.create_user(username, email, password, **extra_fields)
