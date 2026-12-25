.DEFAULT_GOAL := help
.PHONY: help setup up down logs shell psql migrate migrations lint format types security test test-fast check schema seed superuser reset worker \
	fe-install fe-dev fe-dev-host fe-deps fe-reset fe-logs fe-shell fe-check fe-test fe-build api-client dev urls check-all

DC := docker compose
RUN := $(DC) run --rm web
RUN_NODB := $(DC) run --rm --no-deps web

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

# Ends with `up -d` on purpose: `compose run` starts only db and then exits, so
# without it a first run leaves you with a database and no app.
setup: ## First run: create .env, build, migrate, seed roles, start everything
	@test -f .env || (cp .env.example .env && echo "Created .env -- review it before deploying anywhere")
	$(DC) build
	$(RUN) python manage.py migrate
	$(RUN) python manage.py seed_roles
	cd frontend && npm ci
	@echo ""
	@echo "(The host npm ci above is for lint, tests and the client generator."
	@echo " The dev server uses the container's own node_modules.)"
	@echo ""
	$(DC) up -d
	@$(MAKE) --no-print-directory urls
	@echo "  Next: make superuser"
	@echo ""

up: ## Start the whole stack in the background (app on :5173)
	$(RUN) python manage.py migrate
	$(RUN_NODB) python manage.py compilemessages -v 0
	$(DC) up -d
	@$(MAKE) --no-print-directory urls

down: ## Stop the stack, keeping data
	$(DC) down

logs: ## Tail the backend logs
	$(DC) logs -f web

fe-logs: ## Tail the frontend (Vite) logs
	$(DC) logs -f frontend

urls: ## Print where everything is
	@echo ""
	@echo "  App     http://localhost:$${FRONTEND_PORT:-5173}"
	@echo "  Admin   http://localhost:$${WEB_PORT:-8000}/admin/"
	@echo "  Docs    http://localhost:$${WEB_PORT:-8000}/api/v1/docs/"
	@echo ""

shell: ## Django shell
	$(RUN) python manage.py shell

psql: ## Postgres prompt
	$(DC) exec db psql -U lafragua -d lafragua

worker: ## Run the Procrastinate worker
	$(DC) --profile worker up worker

migrate: ## Apply migrations
	$(RUN) python manage.py migrate

migrations: ## Generate migrations for our apps
	$(RUN) python manage.py makemigrations core accounts catalog inventory sales

seed: ## Create or update the preset roles
	$(RUN) python manage.py seed_roles

superuser: ## Create an admin account (starts the stack if it is not up)
	@$(DC) up -d db web
	$(DC) exec web python manage.py createsuperuser

# ---------------------------------------------------------------- quality ----

format: ## Apply isort and black
	$(RUN_NODB) isort .
	$(RUN_NODB) black .
	$(RUN_NODB) ruff check --fix .

lint: ## Check formatting and lint without changing anything
	$(RUN_NODB) black --check --diff .
	$(RUN_NODB) isort --check-only --diff .
	$(RUN_NODB) ruff check .

types: ## mypy, strict
	$(RUN_NODB) mypy apps config

security: ## bandit
	$(RUN_NODB) bandit -c pyproject.toml -r apps config

test: ## Full suite with coverage (fails under 98%)
	$(RUN) pytest --cov --cov-report=term-missing

test-fast: ## Unit tests only, no database
	$(RUN_NODB) pytest -m unit -q

check: lint types security messages-check test ## Everything CI runs
	$(RUN) python manage.py makemigrations --check --dry-run
# 0003_user_username is ignored by name, not by disabling its checks: it adds
# a NOT NULL unique column, which the linter rightly refuses for an online
# migration. Migrations here run as a discrete pre-deploy step with the app
# stopped (ADR-0005), on a table holding a handful of staff rows. Every other
# migration is still held to the rule.
# 0004_unit_cost_precision likewise: it widens one numeric column (14,4 to
# 16,6), which loses no value but rewrites the table under a brief lock.
# 0005 adds the unique name-per-brand index to the same few dozen rows.
# inventory 0004_drop_lot_active drops a column the ledger replaced; nothing is
# deployed yet, so no older code can still be reading it.
# sales 0003 rebuilds the order tables with UUID keys; it stops if any order exists.
	$(RUN) python manage.py lintmigrations --include-apps core accounts catalog inventory sales \
		--ignore-name 0003_user_username 0004_unit_cost_precision \
		0005_ingredient_catalog_ingredient_unique_name_per_brand 0004_drop_lot_active \
		0003_order_identity_and_voids
	@echo ""
	@echo "All gates passed."

schema: ## Regenerate the OpenAPI contract
	$(RUN) python manage.py spectacular --file schema.yml --fail-on-warn
	@echo "Wrote backend/schema.yml"

reset: ## Destroy the database and rebuild it from scratch
	@printf "This deletes all local data. Continue? [y/N] " && read ans && [ "$$ans" = "y" ]
	$(DC) down -v
	$(RUN) python manage.py migrate
	$(RUN) python manage.py seed_roles

# --------------------------------------------------------------- frontend ----
# Two node_modules trees, deliberately:
#
#   container  runs the dev server. Linux binaries, its own named volume, so
#              the whole app comes up with one command and a reviewer needs no
#              Node installed.
#   host       runs lint, typecheck, tests and the client generator. These are
#              called constantly and in CI; a container round-trip per run is
#              latency for no benefit.
#
# After changing package.json run `make fe-install` for the host tree. The
# container reinstalls itself: its entrypoint compares package-lock.json
# against the volume on every start. `make fe-deps` is still here to force it.

FE := cd frontend &&

fe-install: ## Install frontend dependencies
	$(FE) npm ci

fe-dev: ## Vite dev server in the container, in the foreground
	$(DC) up frontend

fe-dev-host: ## Vite dev server on the host instead (needs Node 22+)
	$(FE) npm run dev

fe-deps: ## Force a reinstall of the container's dependencies
	$(DC) run --rm --no-deps --entrypoint npm frontend ci

# Not `down -v`, which would take the database with it.
fe-reset: ## Throw away the container's node_modules volume and rebuild it
	$(DC) rm -sf frontend
	-docker volume rm -f $$(docker volume ls -q --filter name=frontend_node_modules)
	$(DC) up -d frontend

fe-shell: ## Shell inside the frontend container
	$(DC) run --rm --no-deps frontend bash

fe-test: ## Frontend tests with coverage
	$(FE) npm run test:cov

fe-check: ## Everything CI runs for the frontend
	$(FE) npm run check

fe-build: ## Production frontend build
	$(FE) npm run build

messages: ## Extract new server strings into the Spanish catalogue and build it
	$(RUN_NODB) python manage.py makemessages -l es --no-obsolete
	$(RUN_NODB) python manage.py compilemessages -l es

messages-check: ## Fail on a missing, untranslated or fuzzy Spanish string
	$(RUN_NODB) sh scripts/check-messages.sh

api-client: schema ## Regenerate the OpenAPI contract AND the typed TS client
	$(FE) npm run api:generate
	@echo "Wrote frontend/src/api/schema.d.ts"

dev: ## The whole app in Docker, logs in the foreground (Ctrl+C to stop)
	$(RUN) python manage.py migrate
	@$(MAKE) --no-print-directory urls
	$(DC) up

check-all: check fe-check ## Every gate, backend and frontend
	@echo ""
	@echo "Backend and frontend gates passed."
