@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

rem Find a Node 22+ runtime. Prefers one on PATH; falls back to known locations.
set "NODE_EXE="

where node >nul 2>nul
if %errorlevel%==0 (
  for /f "delims=" %%i in ('where node') do (
    set "NODE_EXE=%%i"
    goto :found
  )
)

for %%P in (
  "%LOCALAPPDATA%\Logi\LogiPluginService\PluginHosts\node22\node\node.exe"
  "%ProgramFiles%\nodejs\node.exe"
  "%ProgramFiles(x86)%\nodejs\node.exe"
  "%LOCALAPPDATA%\Programs\nodejs\node.exe"
  "%APPDATA%\nvm\current\node.exe"
) do (
  if exist %%P (
    set "NODE_EXE=%%~P"
    goto :found
  )
)

echo.
echo   Could not find Node.js.
echo   Install it from https://nodejs.org (version 22 or newer), then run this again.
echo.
pause
exit /b 1

:found
echo Using Node: !NODE_EXE!
"!NODE_EXE!" --version
echo.
"!NODE_EXE!" server.mjs
echo.
echo Server stopped.
pause
