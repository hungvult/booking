#!/bin/sh
set -eu

# Encode credentials here rather than via Compose interpolation so special
# characters (/, ?, #, %, @, :) remain valid in WHATWG URL parsing.
# Note: `docker compose exec` skips ENTRYPOINT and sees an empty DATABASE_URL
# unless defined in .env; use `docker compose run --rm backend|migrate ...`.
if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(node -e '
    const user = encodeURIComponent(process.env.POSTGRES_USER ?? "booking");
    const pass = encodeURIComponent(process.env.POSTGRES_PASSWORD ?? "booking");
    const db = encodeURIComponent(process.env.POSTGRES_DB ?? "booking");
    process.stdout.write(`postgresql://${user}:${pass}@postgres:5432/${db}?schema=public`);
  ')"
  export DATABASE_URL
fi

exec "$@"
