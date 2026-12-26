@echo off
setlocal
set "PSModulePath="
set "NODE_OPTIONS="
for %%F in (Desktop.ps1 LeafVein.ps1 Welcome.ps1 Rhine.ps1 Rhine.xaml Windows.ps1) do if not exist "%~dp0engine\%%F" goto incomplete
pushd "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -File "%~dp0engine\Desktop.ps1" -Action Settings
set "Result=%errorlevel%"
if not "%Result%"=="0" if not "%Result%"=="2" pause
popd
exit /b %Result%
:incomplete
set "LEAF_ENTRY=%~f0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "Get-Content -LiteralPath $env:LEAF_ENTRY -Encoding UTF8 -Tail 1"
if errorlevel 1 echo LeafVein - Missing files. Right-click the ZIP, choose "Extract All", then open Settings.cmd in the extracted folder.
pause
exit /b 1
叶脉文件不完整。请右键 ZIP 压缩包，选择「全部解压」，再到解压后的文件夹双击 Settings.cmd。
