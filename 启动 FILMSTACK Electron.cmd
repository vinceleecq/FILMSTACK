@echo off
setlocal
set "FILMSTACK_EXE=%~dp0release\win-unpacked\FILMSTACK.exe"
if exist "%FILMSTACK_EXE%" (
  start "" "%FILMSTACK_EXE%"
  exit /b
)
cd /d "%~dp0"
if exist "%~dp0.devtools\node-v24.22.3-win-x64\node.exe" set "PATH=%~dp0.devtools\node-v24.22.3-win-x64;%PATH%"
call npm.cmd run dev
if errorlevel 1 pause
