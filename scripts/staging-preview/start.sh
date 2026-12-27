#!/usr/bin/env bash
set -euo pipefail
umask 077
STATE="$HOME/.local/share/gms-crm-preview"
[[ -f "$STATE/build-dir" ]] || { echo 'Run setup.sh first'; exit 1; }
scratch="$(cat "$STATE/build-dir")"
[[ "$scratch" == "$STATE"/build-* && -d "$scratch/backend/node_modules" ]] || exit 1
cd "$(git rev-parse --show-toplevel)"
if [[ "$(git branch --show-current)" != staging && "$(git rev-parse HEAD)" != "$(git rev-parse refs/remotes/origin/staging 2>/dev/null || true)" ]]; then
  echo 'Staging branch required.' >&2; exit 1
fi
if [[ -S "$STATE/preview.sock" ]] && curl -fsS --max-time 3 http://127.0.0.1:5050/health >/dev/null; then
  echo 'Private staging preview already running.'; exit 0
fi
[[ "${CODESPACES:-}" == true ]] || { echo 'Only Codespaces may start the port relay.'; exit 1; }
[[ "$CODESPACE_NAME" =~ ^[a-z0-9-]+$ && "$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN" == app.github.dev ]] || { echo 'Unrecognized Codespace domain'; exit 1; }
origin="https://$CODESPACE_NAME-5050.$GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN"
# Fail closed: the app never starts outside its loopback-only network namespace.
sudo -n unshare --net true || { echo 'Network isolation unavailable; staging launch blocked'; exit 1; }
rm -f "$STATE/preview.sock"
nohup sudo -n unshare --net bash -ceu 'ip link set lo up; exec runuser -u "$1" -- env -i HOME="$2" PATH="$3" GMS_PREVIEW_NETNS=1 GMS_PREVIEW_MODE=codespaces GMS_PREVIEW_STATE="$4" GMS_PREVIEW_ORIGIN="$5" MONGOMS_VERSION=7.0.24 MONGOMS_DOWNLOAD_DIR="$4/mongo-binary" node "$6/backend/scripts/staging-preview-server.cjs"' -- "$USER" "$HOME" "$PATH" "$STATE" "$origin" "$scratch" > "$STATE/preview.log" 2>&1 < /dev/null &
for i in $(seq 1 120); do [[ -S "$STATE/preview.sock" ]] && break; sleep 1; done
[[ -S "$STATE/preview.sock" ]] || { echo 'Isolated app failed; inspect private preview.log'; exit 1; }
nohup env -i HOME="$HOME" PATH="$PATH" GMS_PREVIEW_STATE="$STATE" node "$scratch/backend/scripts/staging-preview-relay.cjs" > "$STATE/relay.log" 2>&1 < /dev/null &
for i in $(seq 1 15); do curl -fsS --max-time 3 http://127.0.0.1:5050/health >/dev/null && { echo 'Private preview healthy on port 5050. Keep visibility private.'; exit 0; }; sleep 1; done
echo 'Preview relay health check failed'; exit 1
