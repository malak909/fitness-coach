@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

rem Builds the Android app end to end and drops NextSet.apk in this folder.

call :findnode
if not defined NODE_EXE (
  echo   Node.js not found. Install Node 22+ from https://nodejs.org
  pause & exit /b 1
)

set "STUDIO=%ProgramFiles%\Android\Android Studio"
if not exist "!STUDIO!\jbr\bin\java.exe" (
  echo   Android Studio's bundled JDK not found at:
  echo     !STUDIO!\jbr
  echo   Install Android Studio, or set JAVA_HOME to a JDK 17+ and rerun.
  pause & exit /b 1
)
set "JAVA_HOME=!STUDIO!\jbr"

echo.
echo   [1/3] Rebuilding the web app and syncing it into the APK...
"!NODE_EXE!" build.mjs || goto :fail

echo   [2/3] Checking the rules engine...
"!NODE_EXE!" selftest.mjs >nul || goto :fail
"!NODE_EXE!" selftest-phone.mjs >nul || goto :fail
"!NODE_EXE!" selftest-equipment.mjs >nul || goto :fail
"!NODE_EXE!" selftest-ffe.mjs >nul || goto :fail
"!NODE_EXE!" selftest-swaps.mjs >nul || goto :fail
"!NODE_EXE!" selftest-rx.mjs >nul || goto :fail
"!NODE_EXE!" selftest-lists.mjs >nul || goto :fail
"!NODE_EXE!" selftest-history.mjs >nul || goto :fail
"!NODE_EXE!" selftest-review.mjs >nul || goto :fail
"!NODE_EXE!" selftest-flow.mjs >nul || goto :fail
"!NODE_EXE!" selftest-pick.mjs >nul || goto :fail
"!NODE_EXE!" selftest-cardio.mjs >nul || goto :fail
"!NODE_EXE!" selftest-gym.mjs >nul || goto :fail
"!NODE_EXE!" selftest-progress.mjs >nul || goto :fail
"!NODE_EXE!" selftest-own.mjs >nul || goto :fail
"!NODE_EXE!" selftest-match.mjs >nul || goto :fail
"!NODE_EXE!" selftest-stations.mjs >nul || goto :fail

echo   [3/3] Building the APK...
pushd android
call .\gradlew.bat assembleRelease --console=plain -q || (popd & goto :fail)
popd

copy /y "android\app\build\outputs\apk\release\app-release.apk" "NextSet.apk" >nul

echo.
echo   Done:  %CD%\NextSet.apk
echo.
echo   To put it on your phone, either:
echo     - plug in the phone with USB debugging on, then run:  install-apk.cmd
echo     - or copy NextSet.apk to the phone and tap it
echo.
pause
exit /b 0

:fail
echo.
echo   Build failed - see the error above. Nothing was copied.
pause
exit /b 1

:findnode
set "NODE_EXE="
where node >nul 2>nul
if %errorlevel%==0 (
  for /f "delims=" %%i in ('where node') do ( set "NODE_EXE=%%i" & exit /b )
)
for %%P in (
  "%LOCALAPPDATA%\Logi\LogiPluginService\PluginHosts\node22\node\node.exe"
  "%ProgramFiles%\nodejs\node.exe"
  "%LOCALAPPDATA%\Programs\nodejs\node.exe"
) do if exist %%P set "NODE_EXE=%%~P"
exit /b
