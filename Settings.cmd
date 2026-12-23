@echo off
setlocal
set "PSModulePath="
set "NODE_OPTIONS="
pushd "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -File "%~dp0engine\LeafVein.ps1" -Action Settings
set "Result=%errorlevel%"
if errorlevel 1 pause
popd
exit /b %Result%
