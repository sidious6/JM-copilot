#!/usr/bin/env bash
# Build official release of AIGC Prompt Copilot extension
# Usage: pnpm build:official
# Output: dist/aigc-prompt-copilot-official-v<version>.zip

set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
DIST_DIR="apps/extension/dist"
OUT_NAME="aigc-prompt-copilot-official-v${VERSION}.zip"
OUT_DIR="dist"

# Official Supabase config (same as .env for now; replace when deploying to production)
export VITE_SUPABASE_URL="${VITE_SUPABASE_URL:-https://bxzvjpfwevjdofomqfbs.supabase.co}"
export VITE_SUPABASE_ANON_KEY="${VITE_SUPABASE_ANON_KEY:-eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ4enZqcGZ3ZXZqZG9mb21xZmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE5OTMyMjcsImV4cCI6MjA4NzU2OTIyN30.8gFknulqjsZ6Xa4R0XWcWLrTiRNGqeBUyvCmHnxeluE}"
# Official API base URL (replace with production URL when deployed)
export VITE_API_BASE_URL="${VITE_API_BASE_URL:-http://localhost:3000}"

echo "=== Building official release v${VERSION} ==="
echo "  VITE_SUPABASE_URL=${VITE_SUPABASE_URL}"
echo "  VITE_API_BASE_URL=${VITE_API_BASE_URL}"

# 1. Build shared package
echo "--- Building shared package ---"
pnpm --filter @aigc/shared build

# 2. Build extension
echo "--- Building extension ---"
pnpm --filter @aigc/extension build

# 3. Package as zip
echo "--- Packaging zip ---"
mkdir -p "${OUT_DIR}"
rm -f "${OUT_DIR}/${OUT_NAME}"
cd "${DIST_DIR}"
zip -r "../../${OUT_DIR}/${OUT_NAME}" . -x "*.map"
cd ../..

echo "=== Done: ${OUT_DIR}/${OUT_NAME} ==="
