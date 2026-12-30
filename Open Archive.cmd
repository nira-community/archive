@echo off
cd /d "%~dp0"
node tools\refresh.cjs
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "%~dp0index.html"
