@echo off
setlocal
if not exist "%~dp0LeafVein.exe" goto incomplete
"%~dp0LeafVein.exe" --shortcuts
exit /b %errorlevel%
:incomplete
set "LEAF_ENTRY=%~f0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "Get-Content -LiteralPath $env:LEAF_ENTRY -Encoding UTF8 -Tail 1"
if errorlevel 1 echo LeafVein - Missing files. Right-click the ZIP, choose "Extract All", then open Shortcut.cmd in the extracted folder.
pause
exit /b 1
叶脉文件不完整。请右键 ZIP 压缩包，选择「全部解压」，再到解压后的文件夹双击 Shortcut.cmd。
