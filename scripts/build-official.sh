#!/usr/bin/env bash
# Build a packaged zip of the Prompt Copilot extension.
# Usage: pnpm build:official
# Optional env: VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY VITE_API_BASE_URL
# Output: dist/aigc-prompt-copilot-official-v<version>.zip

set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
DIST_DIR="apps/extension/dist"
OUT_NAME="aigc-prompt-copilot-official-v${VERSION}.zip"
OUT_DIR="dist"

export VITE_SUPABASE_URL="${VITE_SUPABASE_URL:-}"
export VITE_SUPABASE_ANON_KEY="${VITE_SUPABASE_ANON_KEY:-}"
export VITE_API_BASE_URL="${VITE_API_BASE_URL:-http://localhost:3000}"

echo "=== Building official release v${VERSION} ==="
echo "  VITE_API_BASE_URL=${VITE_API_BASE_URL}"
if [[ -n "${VITE_SUPABASE_URL}" ]]; then
  echo "  VITE_SUPABASE_URL=${VITE_SUPABASE_URL}"
else
  echo "  VITE_SUPABASE_URL=(empty, local SQLite default)"
fi

echo "--- Building shared package ---"
pnpm --filter @aigc/shared build

echo "--- Building extension ---"
pnpm --filter @aigc/extension build

echo "--- Packaging zip ---"
mkdir -p "${OUT_DIR}"
rm -f "${OUT_DIR}/${OUT_NAME}"
cd "${DIST_DIR}"
if command -v zip >/dev/null 2>&1; then
  zip -r "../../${OUT_DIR}/${OUT_NAME}" . -x "*.map"
else
  node -e "
    const fs = require('fs');
    const path = require('path');
    const { spawnSync } = require('child_process');
    const out = path.resolve('../..', '${OUT_DIR}', '${OUT_NAME}');
    const r = spawnSync('tar', ['-a', '-cf', out, '.'], { stdio: 'inherit' });
    if (r.status !== 0) process.exit(r.status ?? 1);
  "
fi
cd ../..

echo "=== Done: ${OUT_DIR}/${OUT_NAME} ==="
