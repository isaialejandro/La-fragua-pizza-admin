# ADR-0010: The React app is the system of record; Django admin is an emergency exit

- **Status:** Accepted
- **Date:** 2026-12-18
- **Slice:** 0.75
- **Amends:** the plan's assumption that data is entered through Django admin
  until Slice 4

## Context

Slice 0 shipped one read-only page, and two symptoms reported on 2026-12-10 —
"logged out I see an empty ingredient table" and "logged in as admin it is
read-only" — share a cause: the SPA has no login, no router and no write UI,
and no way to ask what the signed-in user may do.

Meanwhile the Django admin is a complete back office that bypasses the entire
permission matrix. Every `ModelAdmin` change goes through Django's own
`add/change/delete` permissions, not through `catalog.manage_products` and the
rest of ADR-0007's action codenames. An account that reaches the admin is an
account for which the matrix does not exist.

Two things follow. Routine data entry cannot live there, or the matrix is
decoration. And the app cannot show the right affordances until the server
tells it what the user holds.

## Decision

**1. The React app is where data is entered.** Every slice from here owes a
full CRUD surface in the SPA. The Django admin is a technical escape hatch:
correcting data the API will not let you edit, inspecting ledger rows and job
state, repairing a user, unblocking an incident. If a task happens twice a
month it belongs in a module — the admin existing is not a reason to leave a
gap in the app.

**2. The admin is superuser-only, at a path from the environment.**
`apps.core.admin_site.SuperuserOnlyAdminSite` overrides `has_permission` to
require `is_active and is_superuser`; Django's default `is_staff` is the wrong
line, because `is_staff` is the flag a manager plausibly gets. The site is
mounted at `DJANGO_ADMIN_PATH`, read from the environment and from SSM in
deployed environments.

The path is obscurity and nothing more. It thins automated probing; the gate
is what keeps people out. The path will appear in server access logs, which
are private — it must never appear in a ticket, a screenshot or a commit.

Making the guarded site the default (via `LaFraguaAdminConfig`) rather than
registering models on a second site is deliberate: every existing
`@admin.register` keeps working and no future one can land on an unguarded
site by forgetting something.

**3. `GET /api/v1/me/` is how the client learns its capabilities.** It returns
the user, their roles, and the flattened set of dotted permission codenames —
every permission for a superuser, because that is what the server will
actually allow. `PATCH` accepts exactly two fields, `language` and
`full_name`.

Hiding a button the user does not hold is courtesy. The server checks every
request regardless (ADR-0007); `/me` never becomes the authorization.

**4. The interface language lives on the user row.** `User.language`, default
`es`. A browser preference does not follow a person to the tablet at the
counter, and a shared tablet is the normal case here. Content language stays
separate — a record may hold both `es` and `en` (ADR-0003).

## Consequences

- Slices 1–4 are wider: each one owes list, form and permission-gating work in
  the SPA. The list and form frameworks built in this slice are what keep that
  from being three ad-hoc rewrites.
- A 403 must render "no tienes permiso para ver esto". An empty table is the
  defect that started this, and it is now a test, not a convention.
- Unfold's default `AppConfig` replaces `admin.site` in `ready()`, so
  `INSTALLED_APPS` uses `unfold.apps.BasicAppConfig` and the guarded site
  inherits `UnfoldAdminSite`. Upgrading Unfold means re-checking that
  `admin.site` is still ours — asserted by a test rather than remembered.
- `DJANGO_ADMIN_PATH` is one more parameter per environment. It is not a
  secret in the cryptographic sense, but it is stored with them.

## Alternatives rejected

**Leave data entry in the admin until Slice 4.** Cheapest today, and it makes
the permission matrix fiction for four slices — the people doing data entry
would be the people holding admin access.

**Remove the admin entirely.** Tempting, and wrong at 3 a.m. during an
incident: inspecting Procrastinate job state or repairing a role through a
shell is strictly worse than a page that already exists.

**Keep `is_staff` as the gate and rely on the obscure path.** The path leaks
to logs, browser history and bookmarks. A gate that fails open on disclosure
is not a gate.
