#!/usr/bin/env bash
# Production-install smoke test for TableTamer (v1.5.0, item 1).
# author: 0xWulf | description: prove the bundled server runs with a lean
#   `npm ci --omit=dev --ignore-scripts` install (no vite in node_modules)
#   and serves the app shell, /healthz, an immutable hashed asset and a
#   JSON 404 for /api/*. Runs in a temp copy OUTSIDE the repo.
# date: 2026-12-05
# usage: bash scripts/prod-install-smoke.sh
#   PROD_SMOKE_PORT (default 5098) — local-only test port, never 5000-5050
#   PROD_SMOKE_WORK (default: a fresh mktemp dir, removed on exit)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PROD_SMOKE_PORT:-5098}"
WORK="${PROD_SMOKE_WORK:-}"
KEEP_WORK=0
if [ -z "$WORK" ]; then
  WORK="$(mktemp -d /tmp/tabletamer-prod-smoke-XXXXXX)"
else
  KEEP_WORK=1
  mkdir -p "$WORK"
fi

cleanup() {
  if [ -n "${SERVER_PID:-}" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  if [ "$KEEP_WORK" -eq 0 ]; then rm -rf "$WORK"; fi
}
trap cleanup EXIT

echo "== prod-install smoke: work dir $WORK, port $PORT =="

# The port must be free: never touch a server we did not start.
if command -v ss >/dev/null 2>&1; then
  if ss -ltn | grep -qE ":${PORT} "; then
    echo "ERROR: port $PORT is already in use; refusing to touch it" >&2
    exit 1
  fi
fi

for f in dist package.json package-lock.json ecosystem.config.cjs; do
  if [ ! -e "$ROOT/$f" ]; then
    echo "ERROR: $ROOT/$f missing — run 'npm run build' first" >&2
    exit 1
  fi
done

cp -r "$ROOT/dist" "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/ecosystem.config.cjs" "$WORK/"

cd "$WORK"
echo "== npm ci --omit=dev --ignore-scripts =="
npm ci --omit=dev --ignore-scripts --no-audit --no-fund

if [ -d node_modules/vite ] || [ -d node_modules/@vitejs ] || [ -d node_modules/tailwindcss ] || [ -d node_modules/@tailwindcss ]; then
  echo "ERROR: a dev-only build package is present in the production install" >&2
  exit 1
fi
echo "ok: node_modules has no vite / @vitejs / tailwindcss / @tailwindcss"

echo "== start NODE_ENV=production PORT=$PORT node dist/index.js =="
NODE_ENV=production HOST=127.0.0.1 PORT="$PORT" node dist/index.js &
SERVER_PID=$!

BASE="http://127.0.0.1:${PORT}"
for i in $(seq 1 60); do
  if curl -sf "$BASE/healthz" >/dev/null 2>&1; then break; fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "ERROR: server process exited before answering /healthz" >&2
    exit 1
  fi
  sleep 0.5
done

echo "== GET /healthz =="
HEALTH="$(curl -sf "$BASE/healthz")"
echo "$HEALTH"
[ "$HEALTH" = '{"status":"ok","service":"tabletamer"}' ] || { echo "ERROR: unexpected /healthz body" >&2; exit 1; }

echo "== GET / (app shell) =="
CODE="$(curl -s -o "$WORK/index.html" -w '%{http_code}' "$BASE/")"
echo "status=$CODE"
[ "$CODE" = "200" ] || { echo "ERROR: GET / != 200" >&2; exit 1; }
grep -q "TableTamer" "$WORK/index.html" || { echo "ERROR: app shell does not mention TableTamer" >&2; exit 1; }
grep -qi "cache-control" <(curl -sI "$BASE/") || true
CACHE="$(curl -sI "$BASE/" | tr -d '\r' | grep -i '^cache-control:' || true)"
echo "index cache header: ${CACHE:-<none>}"

echo "== GET /assets/<real hashed file> (immutable) =="
ASSET="$(ls "$WORK/dist/public/assets/" | grep -E '\.js$' | head -1)"
[ -n "$ASSET" ] || { echo "ERROR: no built asset found" >&2; exit 1; }
ACODE="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/assets/$ASSET")"
ACACHE="$(curl -sI "$BASE/assets/$ASSET" | tr -d '\r' | grep -i '^cache-control:' || true)"
echo "asset=$ASSET status=$ACODE $ACACHE"
[ "$ACODE" = "200" ] || { echo "ERROR: asset != 200" >&2; exit 1; }
echo "$ACACHE" | grep -qi 'immutable' || { echo "ERROR: asset not immutable" >&2; exit 1; }

echo "== GET /api/x (JSON 404) =="
APICODE="$(curl -s -o "$WORK/api.json" -w '%{http_code}' "$BASE/api/x")"
echo "status=$APICODE body=$(cat "$WORK/api.json")"
[ "$APICODE" = "404" ] || { echo "ERROR: /api/x != 404" >&2; exit 1; }

echo "== stop server by PID $SERVER_PID =="
kill "$SERVER_PID"
wait "$SERVER_PID" 2>/dev/null || true
SERVER_PID=""

echo "PROD-INSTALL SMOKE OK"
