@echo off
setlocal
set "PSModulePath="
set "NODE_OPTIONS="
pushd "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -File "%~dp0engine\LeafVein.ps1" -Action Check
set "Result=%errorlevel%"
pause
popd
exit /b %Result%
