#Requires -Version 7.2
# Compile the Windows .NET Framework entry point for exactly the ZIP just built.
param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference='Stop'
$zipPath=(Get-Item -LiteralPath $Zip).FullName
$exe=[IO.Path]::ChangeExtension($zipPath,'.exe')
$package=[IO.Path]::GetFileNameWithoutExtension($zipPath)
if(Test-Path -LiteralPath $exe){throw 'Launcher target already exists.'}
$compiler=Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if(![IO.File]::Exists($compiler)){throw 'The Windows .NET Framework 4.x C# compiler is required.'}
$wpf=Join-Path (Split-Path -Parent $compiler) 'WPF'
$shell=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine\Rhine.xaml'
$index=Join-Path ([IO.Path]::GetDirectoryName($exe)) ([Guid]::NewGuid().ToString('N')+'.index')
$identity=(Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.Substring(0,12)
$archive=[IO.Compression.ZipFile]::OpenRead($zipPath)
try {
  $files=foreach($item in $archive.Entries){
    if(!$item.FullName.StartsWith("$package/",[StringComparison]::Ordinal)){throw 'Unexpected ZIP root.'}
    $src=$item.Open()
    try { $hash=(Get-FileHash -InputStream $src -Algorithm SHA256).Hash }
    finally { $src.Dispose() }
    $hash+' '+$item.FullName.Substring($package.Length+1)
  }
} finally { $archive.Dispose() }
try {
  [IO.File]::WriteAllLines($index,(@("$package-$identity")+$files),[Text.UTF8Encoding]::new($false))
  $argsList=@('/nologo','/target:winexe','/platform:x64','/optimize+','/warnaserror+','/codepage:65001',
    '/reference:System.IO.Compression.dll',"/win32icon:$PSScriptRoot\LeafVein.ico",
    '/reference:System.Xaml.dll',"/reference:$wpf\WindowsBase.dll","/reference:$wpf\PresentationCore.dll",
    "/reference:$wpf\PresentationFramework.dll","/reference:$wpf\UIAutomationTypes.dll","/resource:$shell,LeafVein.Rhine.xaml",
    "/resource:$zipPath,LeafVein.zip","/resource:$index,LeafVein.index","/out:$exe","$PSScriptRoot\Launcher.cs")
  & $compiler @argsList | Out-Host
  if($LASTEXITCODE -or ![IO.File]::Exists($exe)){throw 'Launcher build failed.'}
} finally { [IO.File]::Delete($index) }
