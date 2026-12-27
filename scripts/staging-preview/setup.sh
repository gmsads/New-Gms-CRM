#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(git rev-parse --show-toplevel)"
if [[ "$(git branch --show-current)" != staging && "$(git rev-parse HEAD)" != "$(git rev-parse refs/remotes/origin/staging 2>/dev/null || true)" ]]; then
  echo 'Staging branch required.' >&2; exit 1
fi
case "$(git remote get-url origin)" in
  https://github.com/gmsads/New-Gms-CRM|https://github.com/gmsads/New-Gms-CRM.git|git@github.com:gmsads/New-Gms-CRM.git) ;;
  *) echo 'Unexpected repository'; exit 1 ;;
esac
STATE="$HOME/.local/share/gms-crm-preview"
mkdir -p "$STATE"
chmod 700 "$STATE"
if [[ -e "$STATE/preview.sock" ]]; then echo 'Stop the previous preview before rebuilding'; exit 1; fi
# No checkout modifications, no .env, no production secrets; build only committed staging sources.
scratch="$(mktemp -d "$STATE/build-XXXXXXXX")"
git archive HEAD backend frontend scripts/staging-preview | tar -x -C "$scratch"
find "$scratch/backend" "$scratch/frontend" -type f -name '.env*' -delete
mkdir -p "$STATE/mongo-binary"
# The isolated preview has no third-party font traffic; use system fallbacks.
sed -i '/fonts.googleapis.com/d; /fonts.gstatic.com/d' "$scratch/frontend/index.html"
export PATH
(cd "$scratch/backend"; env -i HOME="$HOME" PATH="$PATH" MONGOMS_DISABLE_POSTINSTALL=1 npm ci --no-audit --no-fund)
(cd "$scratch/frontend"; env -i HOME="$HOME" PATH="$PATH" npm ci --no-audit --no-fund; env -i HOME="$HOME" PATH="$PATH" VITE_API_URL=/api VITE_GMS_STAGING_PREVIEW=1 npm run build)
(cd "$scratch/backend"; env -i HOME="$HOME" PATH="$PATH" MONGOMS_VERSION=7.0.24 MONGOMS_DOWNLOAD_DIR="$STATE/mongo-binary" node -e 'const {MongoMemoryServer}=require("mongodb-memory-server"); (async()=>{const m=await MongoMemoryServer.create();await m.stop()})().catch(e=>{console.error(e.message);process.exit(1)})')
printf '%s\n' "$scratch" > "$STATE/build-dir"
echo 'Staging-only build prepared.'
