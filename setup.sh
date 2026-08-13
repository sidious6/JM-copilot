#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "[FAIL] 未找到 Node.js。"
  if [[ "$(uname -s)" == "Darwin" ]]; then
    echo "macOS 推荐:  brew install node@20"
    echo "或使用 nvm:  nvm install 20 && nvm use"
  else
    echo "Linux 推荐使用 nvm 安装 Node 20，或到 https://nodejs.org/ 下载。"
  fi
  echo
  exit 1
fi

exec node scripts/setup.mjs "$@"
