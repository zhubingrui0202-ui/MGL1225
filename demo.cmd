@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
if exist "%RUNTIME%\node\bin\node.exe" set "PATH=%RUNTIME%\node\bin;%PATH%"
where pnpm.cmd >nul 2>nul
if errorlevel 1 if exist "%RUNTIME%\bin\fallback\pnpm.cmd" set "PATH=%RUNTIME%\bin\fallback;%PATH%"
node -e "const [v,m]=process.versions.node.split('.').map(Number);process.exit(v>22||v===22&&m>=13?0:1)" >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 24，然后重新双击 demo.cmd。
  pause
  exit /b 1
)
if not exist "node_modules\vite\package.json" (
  where pnpm.cmd >nul 2>nul
  if errorlevel 1 (
    echo 请先安装 pnpm。可以在命令窗口运行 npm install -g pnpm
    pause
    exit /b 1
  )
  echo 第一次演示需要安装项目依赖，请稍候。
  call pnpm.cmd install --frozen-lockfile
  if errorlevel 1 (
    echo 安装未完成，请检查网络后重试。
    pause
    exit /b 1
  )
)
node server\index.js --demo
if errorlevel 1 pause
