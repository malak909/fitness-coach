@echo off
cd /d "%~dp0"
set "ADB=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
if not exist "%ADB%" ( echo   adb not found at %ADB% & pause & exit /b 1 )
if not exist "NextSet.apk" ( echo   No NextSet.apk - run build-apk.cmd first. & pause & exit /b 1 )

echo.
echo   Devices seen:
"%ADB%" devices
echo.
echo   If your phone is not listed: turn on Developer options, enable USB
echo   debugging, plug it in, and tap "Allow" on the phone.
echo.
pause
"%ADB%" install -r "NextSet.apk"
echo.
pause
