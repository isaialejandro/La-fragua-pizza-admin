.DEFAULT_GOAL := help
.PHONY: help setup up down logs shell psql migrate migrations lint format types security test test-fast check schema seed superuser reset worker \
	fe-install fe-dev fe-check fe-test fe-build api-client dev check-all

DC := docker compose
RUN := $(DC) run --rm web
RUN_NODB := $(DC) run --rm --no-deps web

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: ## First run: create .env, build, migrate, seed roles, install the frontend
	@test -f .env || (cp .env.example .env && echo "Created .env -- review it before deploying anywhere")
	$(DC) build
	$(RUN) python manage.py migrate
	$(RUN) python manage.py seed_roles
	cd frontend && npm ci
	@echo ""
	@echo "Ready. Next: make superuser, then make dev"

up: ## Start the stack (http://localhost:8000)
	$(DC) up

down: ## Stop the stack, keeping data
	$(DC) down

logs: ## Tail the web logs
	$(DC) logs -f web

shell: ## Django shell
	$(RUN) python manage.py shell

psql: ## Postgres prompt
	$(DC) exec db psql -U lafragua -d lafragua

worker: ## Run the Procrastinate worker
	$(DC) --profile worker up worker

migrate: ## Apply migrations
	$(RUN) python manage.py migrate

migrations: ## Generate migrations for our apps
	$(RUN) python manage.py makemigrations core accounts catalog

seed: ## Create or update the preset roles
	$(RUN) python manage.py seed_roles

superuser: ## Create an admin account
	$(RUN) python manage.py createsuperuser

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

test: ## Full suite with coverage (fails under 80%)
	$(RUN) pytest --cov --cov-report=term-missing

test-fast: ## Unit tests only, no database
	$(RUN_NODB) pytest -m unit -q

check: lint types security test ## Everything CI runs
	$(RUN) python manage.py makemigrations --check --dry-run
	$(RUN) python manage.py lintmigrations --include-apps core accounts catalog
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
# The frontend runs on the host rather than in a container: bind-mounting
# node_modules on macOS is slow enough to matter, and Vite's dev server wants
# direct filesystem events.

FE := cd frontend &&

fe-install: ## Install frontend dependencies
	$(FE) npm ci

fe-dev: ## Vite dev server (http://localhost:5173, proxies /api to Django)
	$(FE) npm run dev

fe-test: ## Frontend tests with coverage
	$(FE) npm run test:cov

fe-check: ## Everything CI runs for the frontend
	$(FE) npm run check

fe-build: ## Production frontend build
	$(FE) npm run build

api-client: schema ## Regenerate the OpenAPI contract AND the typed TS client
	$(FE) npm run api:generate
	@echo "Wrote frontend/src/api/schema.d.ts"

dev: ## Backend in Docker plus the Vite dev server
	$(DC) up -d web
	@echo "Backend: http://localhost:8000   Admin: http://localhost:8000/admin/"
	$(FE) npm run dev

check-all: check fe-check ## Every gate, backend and frontend
	@echo ""
	@echo "Backend and frontend gates passed."
