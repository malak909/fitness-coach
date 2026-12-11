@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

rem One-time publish of the phone app to GitHub Pages.
rem Safe to run again later: it just pushes and redeploys.

set "REPO=fitness-coach"

echo.
echo ============================================
echo   Publish the phone app to GitHub Pages
echo ============================================
echo.

where gh >nul 2>nul
if errorlevel 1 (
  echo   GitHub CLI not found. Install it from https://cli.github.com
  echo.
  pause
  exit /b 1
)

gh auth status >nul 2>nul
if errorlevel 1 (
  echo   You are not signed in to GitHub yet.
  echo   A browser window will open. Choose:
  echo       GitHub.com  -^>  HTTPS  -^>  Login with a web browser
  echo.
  pause
  gh auth login
  gh auth status >nul 2>nul
  if errorlevel 1 (
    echo.
    echo   Still not signed in. Run deploy.cmd again when you are.
    pause
    exit /b 1
  )
)

for /f "delims=" %%u in ('gh api user --jq .login') do set "USER=%%u"
echo   Signed in as: !USER!
echo.

rem Make sure the committed build is current and the tests pass.
call :findnode
if not defined NODE_EXE (
  echo   Node.js not found - cannot run the build. Install Node 22+ from https://nodejs.org
  pause
  exit /b 1
)
echo   Running checks...
"!NODE_EXE!" selftest.mjs >nul || goto :checkfail
"!NODE_EXE!" build.mjs >nul || goto :checkfail
"!NODE_EXE!" selftest-phone.mjs >nul || goto :checkfail
echo   Checks passed.
echo.

if not exist ".git" (
  git init -b main
  git add -A
  git -c user.name="!USER!" -c user.email="!USER!@users.noreply.github.com" commit -m "Fitness Coach: 8-week block, offline phone app" >nul
)

gh repo view "!USER!/%REPO%" >nul 2>nul
if errorlevel 1 (
  echo   Creating the repository...
  echo   NOTE: it is public, because free GitHub Pages requires that.
  echo         Your training logs are NOT in it - they stay on your phone.
  echo         Your filled-in coach prompt is NOT in it either.
  echo.
  gh repo create "%REPO%" --public --source=. --remote=origin --push
  if errorlevel 1 goto :fail
) else (
  echo   Repository already exists. Pushing...
  git remote get-url origin >nul 2>nul || git remote add origin "https://github.com/!USER!/%REPO%.git"
  git add -A
  git -c user.name="!USER!" -c user.email="!USER!@users.noreply.github.com" commit -m "Update" >nul 2>nul
  git push -u origin main
  if errorlevel 1 goto :fail
)

echo.
echo   Turning on GitHub Pages (built by Actions)...
gh api -X POST "repos/!USER!/%REPO%/pages" -f "build_type=workflow" >nul 2>nul
if errorlevel 1 (
  gh api -X PUT "repos/!USER!/%REPO%/pages" -f "build_type=workflow" >nul 2>nul
)

echo.
echo   Done. The build takes about a minute.
echo.
echo   Your app will be at:
echo       https://!USER!.github.io/%REPO%/
echo.
echo   On your phone: open that link in Chrome, then
echo   menu (three dots) -^> "Add to Home screen" / "Install app".
echo   After it installs once, it works with no signal at all.
echo.
echo   Watch the build:  gh run watch
echo.
pause
exit /b 0

:checkfail
echo.
echo   Checks failed - nothing was pushed. Fix the error above and retry.
pause
exit /b 1

:fail
echo.
echo   Something went wrong above. Nothing is broken locally; you can retry.
pause
exit /b 1

:findnode
set "NODE_EXE="
where node >nul 2>nul
if %errorlevel%==0 (
  for /f "delims=" %%i in ('where node') do (
    set "NODE_EXE=%%i"
    exit /b
  )
)
for %%P in (
  "%LOCALAPPDATA%\Logi\LogiPluginService\PluginHosts\node22\node\node.exe"
  "%ProgramFiles%\nodejs\node.exe"
  "%LOCALAPPDATA%\Programs\nodejs\node.exe"
) do if exist %%P set "NODE_EXE=%%~P"
exit /b
