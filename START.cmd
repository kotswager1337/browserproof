@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist node_modules\playwright\package.json call npm.cmd ci
if errorlevel 1 goto failed
if not exist dist\cli.js call npm.cmd run build
if errorlevel 1 goto failed
if /i "%~1"=="--check" (
  node "dist/cli.js" --version
  exit /b
)
if not "%~1"=="" (
  node "dist/cli.js" %*
  exit /b
)
node "dist/cli.js" --guide
if errorlevel 1 goto failed
echo.
echo Enter one of the commands above. Type exit to close this terminal.
set "PATH=%~dp0launcher-bin;%PATH%"
cmd.exe /d /k
exit /b
:failed
echo Could not start browserproof. See README.md for requirements.
pause
exit /b 1
