@echo off
setlocal
set "FILMSTACK_PYTHON="
for /f "delims=" %%P in ('where node 2^>nul') do if not defined FILMSTACK_NODE set "FILMSTACK_NODE=%%P"
if defined FILMSTACK_NODE for %%P in ("%FILMSTACK_NODE%\..\..\..\python\pythonw.exe") do if exist "%%~fP" set "FILMSTACK_PYTHON=%%~fP"
if not defined FILMSTACK_PYTHON for /f "delims=" %%P in ('where pythonw 2^>nul') do if not defined FILMSTACK_PYTHON set "FILMSTACK_PYTHON=%%P"
if not defined FILMSTACK_PYTHON (
  echo Python with Pillow is required to run FILMSTACK.
  pause
  exit /b 1
)
start "FILMSTACK" "%FILMSTACK_PYTHON%" "%~dp0FILMSTACK.py"
