#!/bin/bash
set -e

echo "=================================="
echo " Prompt Copilot - Quick Setup"
echo "=================================="
echo ""

# Check Node.js
if ! command -v node &> /dev/null; then
  echo "[ERROR] Node.js is required. Please install Node.js >= 18."
  exit 1
fi

NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
  echo "[ERROR] Node.js >= 18 required, found $(node -v)"
  exit 1
fi
echo "[OK] Node.js $(node -v)"

# Check/Install pnpm
if ! command -v pnpm &> /dev/null; then
  echo "[INFO] Installing pnpm..."
  npm install -g pnpm
fi
echo "[OK] pnpm $(pnpm -v)"

# Install dependencies
echo ""
echo "[1/4] Installing dependencies..."
pnpm install

# Setup .env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "[INFO] Created .env from .env.example"
  echo ""
  echo "================================================================"
  echo " Please edit .env and fill in your API Key:"
  echo "   ARK_API_KEY=your-key"
  echo "   ARK_MODEL=your-model-endpoint-id"
  echo ""
  echo " Or skip this step and configure later in the extension settings."
  echo "================================================================"
  echo ""
  read -p "Press Enter to continue (or Ctrl+C to edit .env first)..."
else
  echo "[OK] .env already exists"
fi

# Build
echo ""
echo "[2/4] Building shared package..."
pnpm build:shared

echo ""
echo "[3/4] Building extension..."
pnpm build:extension

echo ""
echo "[4/4] Building API server..."
pnpm build:api

echo ""
echo "=================================="
echo " Setup Complete!"
echo "=================================="
echo ""
echo " 1. Start the API server:"
echo "    pnpm dev:api"
echo ""
echo " 2. Load extension in Chrome/Edge:"
echo "    - Open chrome://extensions"
echo "    - Enable 'Developer mode'"
echo "    - Click 'Load unpacked'"
echo "    - Select: apps/extension/dist"
echo ""
echo " 3. Open jimeng.jianying.com and click"
echo "    the extension icon to open sidebar."
echo ""
echo " 4. If you haven't configured API Key in .env,"
echo "    go to Settings page in the extension to set it."
echo ""
