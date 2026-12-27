#!/usr/bin/env bash
set -euo pipefail
umask 077
STATE="$GMS_PREVIEW_STATE"
cd "$1/backend"
node scripts/staging-preview-server.cjs > "$STATE/preview-ci.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for i in $(seq 1 120); do
  if curl -fsS --max-time 3 http://127.0.0.1:5050/health >/dev/null 2>&1; then break; fi
  kill -0 "$pid" 2>/dev/null || { tail -n 30 "$STATE/preview-ci.log"; exit 1; }
  sleep 1
done
curl -fsS http://127.0.0.1:5050/health >/dev/null
node scripts/staging-screen-tests.cjs
