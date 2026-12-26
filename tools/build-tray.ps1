#Requires -Version 5.1
# Build the standalone Windows x64 tray with the system .NET Framework compiler.
param([Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
if($Output -notmatch '^[A-Za-z]:[\\/]'){throw 'An absolute local tray output path is required.'}
$target=[IO.Path]::GetFullPath($Output)
if([IO.Path]::GetFileName($target) -ine 'LeafVein.Tray.exe'){throw 'Expected a LeafVein.Tray.exe output path.'}
if(Test-Path -LiteralPath $target){throw 'Tray output already exists.'}
$compiler=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$source=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine\LeafTray.cs'
$icon=Join-Path $PSScriptRoot 'LeafVein.ico'
if(![IO.File]::Exists($compiler)){throw 'The Windows .NET Framework 4.x x64 C# compiler is required.'}
if(![IO.File]::Exists($source)){throw 'Missing engine/LeafTray.cs.'}
if(![IO.File]::Exists($icon)){throw 'Missing tools/LeafVein.ico.'}
[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target))
$argsList=@('/nologo','/target:winexe','/platform:x64','/langversion:5','/optimize+','/warnaserror+','/codepage:65001',
  '/reference:System.dll','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll',
  "/win32icon:$icon","/out:$target",$source)
& $compiler @argsList | Out-Host
if($LASTEXITCODE -ne 0 -or ![IO.File]::Exists($target)){throw 'Tray build failed.'}
