#Requires -Version 7.2
# Only a cinema build uses this Windows SDK helper. No redistributable is
# required on the viewer's PC. Invoke the compiler directly, without cmd.exe.
param([Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
$target=[IO.Path]::GetFullPath($Output)
if(Test-Path -LiteralPath $target){throw 'Audio output already exists.'}
$pf=[Environment]::GetFolderPath('ProgramFilesX86')
$vswhere=Join-Path $pf 'Microsoft Visual Studio\Installer\vswhere.exe'
if(!(Test-Path -LiteralPath $vswhere)){throw 'Install Visual Studio C++ x64 Build Tools.'}
$vs=& $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if(!$vs){throw 'Missing Visual Studio C++ x64 Build Tools.'}
$vcVersion=(Get-Content -LiteralPath (Join-Path $vs 'VC\Auxiliary\Build\Microsoft.VCToolsVersion.default.txt') -Raw).Trim()
$vc=Join-Path $vs "VC\Tools\MSVC\$vcVersion"
$sdk=(Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows Kits\Installed Roots').KitsRoot10
$ver=Get-ChildItem -LiteralPath (Join-Path $sdk 'Include') -Directory | Where-Object {
  $_.Name -match '^10\.\d+\.\d+\.\d+$' -and
  (Test-Path -LiteralPath (Join-Path $_.FullName 'um\mfreadwrite.h')) -and
  (Test-Path -LiteralPath (Join-Path $sdk "Lib\$($_.Name)\um\x64\xaudio2.lib"))
} | Sort-Object { [version]$_.Name } -Descending | Select-Object -ExpandProperty Name -First 1
if(!$ver){throw 'Install the Windows 10 or 11 SDK with XAudio2.'}
$src=Join-Path $PSScriptRoot '..\engine\OpeningAudio.cpp'
$obj=Join-Path ([IO.Path]::GetDirectoryName($target)) ("leaf-audio-"+[guid]::NewGuid().ToString('N')+'.obj')
$inc=Join-Path $sdk "Include\$ver"
$libs=Join-Path $sdk "Lib\$ver"
try {
  $argsList=@('/nologo','/std:c++17','/W4','/WX','/EHsc','/O2','/MT','/utf-8','/guard:cf',
    '/D_WIN32_WINNT=0x0A00',"/I$vc\include","/I$inc\um","/I$inc\shared","/I$inc\ucrt","/I$inc\winrt",
    "/Fo$obj","/Fe$target",$src,'/link','/Brepro','/INCREMENTAL:NO','/guard:cf',
    "/libpath:$vc\lib\x64","/libpath:$libs\um\x64","/libpath:$libs\ucrt\x64",
    'ole32.lib','mfplat.lib','mfreadwrite.lib','mfuuid.lib','xaudio2.lib','kernel32.lib')
  & (Join-Path $vc 'bin\Hostx64\x64\cl.exe') @argsList | Out-Host
  if($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $target -PathType Leaf)){throw 'Audio build failed.'}
} finally {
  if(Test-Path -LiteralPath $obj -PathType Leaf){Remove-Item -LiteralPath $obj}
}
