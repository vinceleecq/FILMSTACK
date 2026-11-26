@echo off
setlocal
set "FILMSTACK_NODE=%~dp0.devtools\node-v24.22.3-win-x64"
if not exist "%FILMSTACK_NODE%\node.exe" (
  echo FILMSTACK Node.js environment was not found.
  pause
  exit /b 1
)
set "PATH=%FILMSTACK_NODE%;%PATH%"
cd /d "%~dp0"
echo FILMSTACK development environment
node --version
npm --version
cmd /k
