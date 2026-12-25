@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
set "BUNDLED=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%BUNDLED%" set "NODE=%BUNDLED%"
"%NODE%" server\index.js
if errorlevel 1 pause
