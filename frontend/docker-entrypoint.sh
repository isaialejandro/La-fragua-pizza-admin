#!/bin/sh
#
# Keep the container's node_modules in step with the lockfile.
#
# node_modules is a named volume. Docker seeds it from the image exactly once,
# when the volume is first created, and never again -- not on `up --build`,
# not on a rebuild. So every dependency added after that lands in the image
# and never in the volume, and the dev server dies on an import of a package
# the manifest plainly declares.
#
# That is not hypothetical: the router added in e204abc broke the dev server
# this way. The documented recovery was `make fe-deps`, which is a step
# somebody has to remember on behalf of everybody else. This is the same
# command, run by the machine that knows whether it is needed.
set -e

STAMP="/app/node_modules/.lockfile-sha"
CURRENT="$(sha256sum /app/package-lock.json | cut -d" " -f1)"

if [ ! -r "$STAMP" ] || [ "$(cat "$STAMP")" != "$CURRENT" ]; then
    echo "[entrypoint] Lockfile does not match this volume's node_modules. Installing..."
    if ! npm ci; then
        echo "[entrypoint] npm ci failed."
        echo "[entrypoint] If that was a permission error, something wrote to this"
        echo "[entrypoint] volume as root and the dev server cannot. Recover with:"
        echo "[entrypoint]     make fe-reset"
        exit 1
    fi
    # After npm ci, never before: it empties node_modules, stamp included.
    printf "%s" "$CURRENT" > "$STAMP"
    echo "[entrypoint] Dependencies are up to date."
fi

exec "$@"
