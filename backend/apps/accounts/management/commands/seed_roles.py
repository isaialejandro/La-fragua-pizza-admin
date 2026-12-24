"""Create the preset roles and attach their permissions.

Idempotent: safe to re-run after every slice. Permissions whose app has not
shipped yet are *reported*, never silently dropped -- a role that is quietly
missing a permission is a support call three months later.

    python manage.py seed_roles
    python manage.py seed_roles --prune   # also remove perms not in the preset
"""

from __future__ import annotations

from typing import Any

from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand, CommandParser
from django.db import transaction

from apps.accounts.permissions import ROLE_PRESETS


class Command(BaseCommand):
    help = "Create or update the preset roles from the permission matrix."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--prune",
            action="store_true",
            help="Remove permissions from a role that the preset does not list.",
        )

    @transaction.atomic
    def handle(self, *args: Any, **options: Any) -> None:
        prune: bool = options["prune"]
        known = self._permission_index()
        missing: set[str] = set()

        for role_name, codenames in ROLE_PRESETS.items():
            group, created = Group.objects.get_or_create(name=role_name)

            resolved = []
            for dotted in codenames:
                permission = known.get(dotted)
                if permission is None:
                    missing.add(dotted)
                    continue
                resolved.append(permission)

            if prune:
                group.permissions.set(resolved)
            else:
                group.permissions.add(*resolved)

            verb = "created" if created else "updated"
            self.stdout.write(f"  {verb:8} {role_name:24} {len(resolved)} permission(s)")

        if missing:
            self.stdout.write("")
            self.stdout.write(
                self.style.WARNING(
                    f"{len(missing)} permission(s) in the matrix do not exist yet "
                    f"(their slice has not shipped). Re-run after it does:"
                )
            )
            for dotted in sorted(missing):
                self.stdout.write(f"  - {dotted}")
        else:
            self.stdout.write(self.style.SUCCESS("\nEvery matrix permission resolved."))

    @staticmethod
    def _permission_index() -> dict[str, Permission]:
        """Every permission that currently exists, keyed ``app_label.codename``."""
        return {
            f"{perm.content_type.app_label}.{perm.codename}": perm
            for perm in Permission.objects.select_related("content_type")
        }
