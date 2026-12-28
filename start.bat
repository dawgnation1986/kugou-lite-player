@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 概念播放器 · Kugou Lite

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js，请先安装 Node.js 18 或更高版本：https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [信息] 首次运行：正在安装依赖（使用 npmmirror 镜像）...
  call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
  if errorlevel 1 goto :fail
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo [信息] 正在补齐 Electron 运行文件（约 110MB）...
  set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
  node node_modules\electron\install.js
  if errorlevel 1 goto :fail
)

if not exist "server\kugou-api\node_modules\" (
  echo [信息] 正在安装内置酷狗接口依赖...
  call npm run setup:api
  if errorlevel 1 goto :fail
)

if not exist "dist\index.html" (
  echo [信息] 正在构建界面...
  call npm run build
  if errorlevel 1 goto :fail
)

echo [信息] 正在启动概念播放器...
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0

:fail
echo.
echo [错误] 启动失败，请查看上面的报错信息。
pause
exit /b 1
