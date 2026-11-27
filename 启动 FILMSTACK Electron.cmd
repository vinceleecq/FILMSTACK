@echo off
setlocal
set "FILMSTACK_EXE=%~dp0release\win-unpacked\FILMSTACK.exe"
if exist "%FILMSTACK_EXE%" (
  start "" "%FILMSTACK_EXE%"
  exit /b
)
echo FILMSTACK.exe is missing. Run npm run package:win in the project folder.
pause
exit /b 1
