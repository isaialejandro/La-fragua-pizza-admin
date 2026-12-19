# La Fragua Pizza Admin

Inventory, recipes, production and sales for a single pizzeria that trades only
some weeks per year. The second version of this project, tracking everything
for the business.

Built for an owner plus a few workers, on a PC and a tablet. Spanish first,
English second.

**Status:** Slice 0 (Foundation) complete. Slice 1 (Inventory) is next.

---

## Quick start

Requires Docker and `make`. Node 22+ is needed only to run the frontend tests,
lint and client generator on the host — not to run the app.

```bash
make setup        # .env, build, migrate, seed roles, start the whole stack
make superuser    # create your account
```

Then open `http://localhost:5173/` and sign in with that account. The React
app is where data is entered; Django admin is a superuser-only escape hatch
(ADR-0010).

`setup` leaves Postgres, Django and the Vite dev server running in the
background, so after those two commands the app is already up. Later sessions:
`make up` (background) or `make dev` (logs in the foreground).

Then:

| URL | What |
|---|---|
| `http://localhost:5173/` | **The app.** Sign in here. Vite proxies `/api` to Django, so the session cookie stays same-origin. |
| `http://localhost:8000/admin/` | Django admin — superuser-only emergency exit, not the back office (ADR-0010). Path set by `DJANGO_ADMIN_PATH`. |
| `/api/v1/docs/` | Swagger UI (local only) |
| `/api/v1/schema/` | The OpenAPI contract |
| `/healthz/` · `/readyz/` | Liveness (no DB) · readiness (checks the DB) |

`make help` lists everything else.
**[docs/frontend/](docs/frontend/README.md)** is how to run and use the client
app, with a spec for each of its modules; **[docs/DEV.md](docs/DEV.md)** is the
day-to-day loop for reviewing changes live (short version: code changes need no
rebuild); **[docs/DELIVERY.md](docs/DELIVERY.md)** is how a change reaches the
shop — `local` → ephemeral `qa` → `prod`, one image promoted by digest.

> **Not deployed yet.** Slice 0.5 builds the delivery path (OpenTofu, TLS,
> GHCR, backups, E2E). Until then `prod` and `qa` exist on paper only.

### Before each working session

```bash
make migrate      # after pulling schema changes
make check        # everything CI runs, locally
```

---

## Architecture

```
backend/
  config/settings/   base -> local | prod | test
  apps/
    core/            shared bases, Setting, DayExclusion, IdempotencyKey,
                     units, business_date, logging, API envelope
    accounts/        email-login User, the permission matrix, role presets
    catalog/         Category, Ingredient, PurchasePackage
  schema.yml         the OpenAPI contract (committed on purpose)
frontend/
  src/
    api/             schema.d.ts (generated), typed client, envelope unwrap
    app/             the route tree
    auth/            login, session gate, permission checks
    components/      loading / error / empty states
    hooks/           URL-as-state
    i18n/            interface language, both message catalogues
    lib/             decimal-string formatting
    pages/           screens
    shell/           header, nav, language, theme, account menu
    styles/tokens.css  the palette and type scale
    theme.ts         the Mantine theme, mirroring the tokens
docs/
  adr/               why things are the way they are
infra/               OpenTofu (Slice 7)
```

**Backend.** Django 6.1.4 on Python 3.14, PostgreSQL 18 via psycopg 3, DRF with
drf-spectacular, Procrastinate for background work, django-modeltranslation for
bilingual content, django-unfold for the admin. No Redis — see ADR-0004.

**Frontend.** React 19.3.1, Vite 8.4.1, TypeScript 5.9.3, Mantine 9, TanStack
Query 5, with the API client generated from `backend/schema.yml` by
openapi-typescript. TypeScript is held below 6.1 because typescript-eslint
peer-requires `<6.1.0`, and below 6.0 because openapi-typescript 7 requires
`^5.x` — the codegen tool is the binding constraint (ADR-0008).

### Six things worth knowing before you change anything

1. **Stock is never a column.** It is `SUM(delta_base)` over an append-only
   ledger. There is no `stock_qty`, no running balance, no triggers. (ADR-0001)
2. **An ingredient's base unit is immutable once movements exist.** Conversion
   happens exactly once, at the edge, in `apps/core/units.py`. Everything
   persisted is grams, millilitres or countable each. (ADR-0002)
3. **A restaurant day is not a calendar day.** Operational rows carry an
   explicit `business_date` that rolls over at a configurable hour, plus
   `occurred_at` (when it happened) and `created_at` (when it was recorded).
4. **Deny by default.** A viewset declares `permission_map` per action; an
   undeclared action is refused. A new user has zero permissions. (ADR-0007)
5. **Money and quantities are `Decimal`.** A float in a cost or quantity path is
   a bug. Quantisation happens at one boundary with `ROUND_HALF_UP`.
6. **Migrations are a deploy step, not an entrypoint.** Django has no advisory
   lock around `django_migrations`. (ADR-0005)

### Decisions

| ADR | Decision |
|---|---|
| [0001](docs/adr/0001-append-only-stock-ledger.md) | An append-only movement ledger is the only truth |
| [0002](docs/adr/0002-immutable-base-units.md) | Three base units, immutable, converted only at the edge |
| [0003](docs/adr/0003-bilingual-with-real-columns.md) | Bilingual content via real columns |
| [0004](docs/adr/0004-postgres-queue-no-redis.md) | The task queue lives in Postgres |
| [0005](docs/adr/0005-migrations-are-a-discrete-deploy-step.md) | Migrations run as a discrete pre-deploy step |
| [0006](docs/adr/0006-single-ec2-instance.md) | A single EC2 instance, off switch as a feature |
| [0007](docs/adr/0007-deny-by-default-permissions.md) | Permissions are the atom; roles are bundles |
| [0008](docs/adr/0008-contract-is-the-single-source-of-truth.md) | The OpenAPI contract is the single source of truth for the client |
| [0009](docs/adr/0009-three-environments-ephemeral-qa.md) | Three environments, one artifact, and a QA that does not exist most of the time |
| [0010](docs/adr/0010-react-app-is-the-system-of-record.md) | The React app is the system of record; Django admin is an emergency exit |

---

## The API envelope

Every response has the same four keys, so a client never guesses the shape:

```json
{ "success": true,  "data": {}, "error": null, "meta": {} }
```

```json
{ "success": false, "data": null,
  "error": { "code": "not_found", "message": "...", "details": {} },
  "meta": {} }
```

`error.code` is a stable machine identifier — branch on it freely, it will not
be reworded. `error.message` is operator-facing and translated. `meta` always
carries a `correlation_id`, which also comes back in the `X-Correlation-ID`
header and appears on every log line for that request.

### Writing a quantity

Send a human unit and let the server convert, or send base units directly —
one or the other, never both:

```json
{ "ingredient": 1, "label": "Costal 25 kg", "qty": "25", "unit": "kg" }
```

```json
{ "ingredient": 1, "label": "Costal 25 kg", "qty_in_base": "25000.000" }
```

---

## Roles

Six clonable presets, created by `make seed`. Edit them in the admin; they are
Django Groups, not code.

| Role | Can |
|---|---|
| Administrador | Everything |
| Gerente de Inventario | Stock, counts, purchases, costs |
| Gerente de Ventas | Menu, prices, orders, customers, financials |
| **Comprador** | Log a purchase and submit a receipt — *cannot* adjust stock, approve its own receipt, or see margins |
| Pizzero | Recipes, batches, waste, counts |
| Cajero | Take orders, reprint tickets |

`seed_roles` reports any permission whose slice has not shipped yet rather than
skipping it silently. Re-run it after each slice.

---

## Quality gates

CI runs black, isort, ruff, mypy (strict), bandit, the full test suite at a
hard 80% coverage floor, `makemigrations --check`, django-migration-linter, an
OpenAPI contract diff, and a production image build.

The frontend job additionally checks format, lint (`--max-warnings 0`),
`tsc`, vitest at an 80% floor, a production build, and that the generated
client still matches the contract.

Current: **backend 244 tests at 98.7%, frontend 101 tests at 98%.** The
backend coverage floor is set to 98 so it cannot regress.

```bash
make check-all  # every gate, both halves
make check      # backend only
make fe-check   # frontend only
make api-client # regenerate the contract AND the typed client
```

Both `backend/schema.yml` and `frontend/src/api/schema.d.ts` are committed on
purpose, and CI fails if either drifts from the code. ADR-0008 explains why —
briefly, the contract once lied about the response envelope and nothing noticed
until a client was generated from it.

### One caveat

`frontend/eslint.config.js` is excluded from the lint run. A
`config-protection` hook in this environment blocks edits to that file, so the
standard `disableTypeChecked` override for plain-JS configs cannot be added,
and type-aware rules crash when they reach it. Everything under `src/` is
linted normally. If you remove that hook, delete the `--ignore-pattern` from
the `lint` scripts in `frontend/package.json`.

---

## Build order

Recipes come before Batch, because a batch *is* the execution of a recipe
version against stock.

| # | Slice | State |
|---|---|---|
| 0 | Foundation | **Done** |
| 1 | Inventory — ledger, lots, FEFO, counts, waste | Next |
| 2 | Recipes — immutable versions, cost rollup | |
| 3 | Batch — dough, yield variance, reconciliation | |
| 4 | Sales — menu, slices, orders, day close | |
| 5 | Offline — snapshot, outbox, review | |
| 6 | Intake — Telegram bot, photo extraction, matching | |
| 7 | Observability + IaC hardening | |

The full plan, including the domain research behind these decisions, lives in
`docs/plan/` — untracked by design, alongside the repo rather than in it.

---

## Notes

- `.env` is gitignored. `.env.example` is the template; the only secret it
  carries is a placeholder.
- Production refuses to boot on a development secret key or empty
  `ALLOWED_HOSTS` — `config/settings/prod.py` raises rather than serving.
- Receipt intake is **photo only**. The CFDI path was considered in depth and
  dropped: supermarket *facturas* are handled through normal accounting,
  outside this system.
