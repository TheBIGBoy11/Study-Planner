@echo off
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo First start: installing the app window. This needs internet once.
  call npm install
  call npx electron --version
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo Installation did not finish. Check that Node.js is installed and you are online.
  pause
  exit /b 1
)
start "" "node_modules\electron\dist\electron.exe" "."
