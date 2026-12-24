"""Username becomes the login identifier; email stays, as the way back in.

Expand/contract in one file, which is safe here only because the column is
new: add it nullable, fill every row, then tighten. A single non-null
``AddField`` would fail on any existing user (ADR-0005).

The backfill derives a username from the email local part, because that is
the string the person already recognises. Characters the field does not
allow are dropped, and a collision takes a numeric suffix -- two different
addresses can share a local part, and the constraint added at the end is
case-insensitive.
"""

from __future__ import annotations

import re
from typing import Any

import django.core.validators
import django.db.models.functions.text
from django.db import migrations, models

#: Keep in step with ``apps.accounts.models.USERNAME_RE``. Duplicated on
#: purpose: a migration must keep working when the model moves on.
_DISALLOWED = re.compile(r"[^\w.-]")


def _candidate(email: str, pk: int) -> str:
    local = email.split("@", 1)[0]
    cleaned = _DISALLOWED.sub("", local).strip(".-")[:140]
    # An address of nothing but punctuation leaves an empty string, and an
    # empty username would fail the validator it is about to be given.
    return cleaned.lower() or f"user{pk}"


def fill_usernames(apps: Any, schema_editor: Any) -> None:
    User = apps.get_model("accounts", "User")
    taken: set[str] = set()

    for user in User.objects.order_by("pk").iterator():
        base = _candidate(user.email, user.pk)
        username = base
        suffix = 2
        while username in taken:
            username = f"{base}{suffix}"
            suffix += 1
        taken.add(username)
        user.username = username
        user.save(update_fields=["username"])


def drop_usernames(apps: Any, schema_editor: Any) -> None:
    """Reverse: the column itself goes with the AddField, so nothing to undo."""


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_user_language")]

    operations = [
        migrations.AddField(
            model_name="user",
            name="username",
            field=models.CharField(max_length=150, null=True, verbose_name="username"),
        ),
        migrations.RunPython(fill_usernames, drop_usernames),
        migrations.AlterField(
            model_name="user",
            name="username",
            field=models.CharField(
                help_text="What this person types to sign in. 150 characters or fewer.",
                max_length=150,
                unique=True,
                validators=[
                    django.core.validators.RegexValidator(
                        "^[\\w.-]+\\Z",
                        "Letters, digits and . _ - only. No spaces, no @.",
                    )
                ],
                verbose_name="username",
            ),
        ),
        migrations.AlterField(
            model_name="user",
            name="email",
            field=models.EmailField(
                help_text=(
                    "Where a password-reset link is sent. Required: without it "
                    "there is no way back in."
                ),
                max_length=254,
                unique=True,
                verbose_name="email address",
            ),
        ),
        migrations.AlterModelOptions(
            name="user",
            options={
                "ordering": ["username"],
                "permissions": [
                    ("manage_users", "Can create, edit and deactivate users"),
                    ("manage_roles", "Can create roles and change their permissions"),
                    ("view_audit_log", "Can view the audit log"),
                ],
                "verbose_name": "user",
                "verbose_name_plural": "users",
            },
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(
                django.db.models.functions.text.Lower("username"),
                name="user_username_ci_unique",
            ),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(
                django.db.models.functions.text.Lower("email"),
                name="user_email_ci_unique",
            ),
        ),
    ]
