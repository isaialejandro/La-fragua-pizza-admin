# syntax=docker/dockerfile:1
#
# Development image for the Vite dev server. There is no prod target here: in
# production the frontend is a pile of static files built by CI and served by
# the reverse proxy, not a running Node process (ADR-0006).

# Debian rather than Alpine. The lockfile resolves glibc-flavoured native
# binaries for Rollup and esbuild; musl is a separate resolution with its own
# failure modes and nothing to gain. Trixie matches the Python and Postgres
# images already in the stack.
FROM node:24-trixie-slim AS base

ENV NODE_ENV=development \
    npm_config_update_notifier=false

WORKDIR /app

# ---------- dev ----------
FROM base AS dev

# Manifests first, so editing source does not reinstall 400 packages.
COPY package.json package-lock.json ./
RUN npm ci

# Source is bind-mounted at runtime. Copying it anyway keeps the image usable
# on its own -- `docker compose run --rm frontend npm run build` works without
# a mount, which is what makes it safe to use in CI later.
COPY . .

# Vite writes its dependency cache to node_modules/.vite, so the tree must be
# writable by the runtime user.
RUN chown -R node:node /app
USER node

EXPOSE 5173

# --host is in the compose command rather than baked in, so the image stays
# usable for one-off builds that should not open a socket.
CMD ["npm", "run", "dev"]
