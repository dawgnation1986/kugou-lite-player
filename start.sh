#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未找到 Node.js，请先安装 Node.js 18 或更高版本：https://nodejs.org/"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "[信息] 首次运行：正在安装依赖..."
  npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
fi

if [ ! -x node_modules/electron/dist/electron ]; then
  echo "[信息] 正在补齐 Electron 运行文件..."
  ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js
fi

if [ ! -d server/kugou-api/node_modules ]; then
  echo "[信息] 正在安装内置酷狗接口依赖..."
  npm run setup:api
fi

if [ ! -f dist/index.html ]; then
  echo "[信息] 正在构建界面..."
  npm run build
fi

echo "[信息] 正在启动概念播放器..."
exec node_modules/.bin/electron . "$@"