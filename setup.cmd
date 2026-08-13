@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [FAIL] 未找到 Node.js。
  echo 请从 https://nodejs.org/ 安装 20 LTS，安装时勾选 "Add to PATH"，
  echo 然后重新打开命令提示符或 PowerShell，再双击本文件。
  echo.
  pause
  exit /b 1
)

node scripts\setup.mjs %*
set EXITCODE=%ERRORLEVEL%
if not "%EXITCODE%"=="0" (
  echo.
  pause
)
exit /b %EXITCODE%
