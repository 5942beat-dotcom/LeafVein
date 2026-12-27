[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Packages,
    [Parameter(Mandatory=$true)][string]$Artwork,
    [Parameter(Mandatory=$true)][string]$Output
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$source=[IO.Path]::GetFullPath($PSScriptRoot)
$root=[IO.Path]::GetFullPath((Join-Path $source '..\..\..'))
$packagesPath=(Resolve-Path -LiteralPath $Packages).Path
$assets=(Resolve-Path -LiteralPath $Artwork).Path
$outDir=[IO.Path]::GetFullPath($Output)
if($outDir.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase) -or $outDir -eq $root){throw 'Build in a separate local directory.'}
if(!(Test-Path -LiteralPath $outDir)){[void][IO.Directory]::CreateDirectory($outDir)}
$file=Join-Path $outDir 'MorningDew-1.0.1-Setup-win-x64.exe'
if(Test-Path -LiteralPath $file){throw 'Use a new build directory.'}
$fx=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$roslyn=Get-ChildItem -Path "$env:ProgramFiles\dotnet\sdk\*\Roslyn\bincore\csc.dll" -File |
    Sort-Object -Property @{Expression={[version]$_.Directory.Parent.Parent.Name.Split('-')[0]}} -Descending |Select-Object -First 1
if(!$roslyn){throw 'Windows x64, .NET Framework 4.8 and .NET SDK required.'}
$refs=@('mscorlib','System','System.Core','System.Web.Extensions','System.Management','System.Xml','System.Xaml',
    'System.IO.Compression','System.Security','WPF\WindowsBase','WPF\PresentationCore','WPF\PresentationFramework')
$options=@('-nologo','-noconfig','-nostdlib+','-utf8output','-langversion:7.3','-codepage:65001','-target:winexe',
    '-platform:x64','-deterministic+','-optimize+','-warnaserror+',"-out:$file",
    "-win32icon:$assets\Dew.ico","-win32manifest:$source\app.manifest","-pathmap:$source=/wizard")
foreach($r in $refs){$options+="-reference:$fx\$r.dll"}
$editions=@(
    @('MorningDew-1.0.1-Voice-win-x64.zip','Voice.zip','30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03'),
    @('MorningDew-1.0.1-win-x64.zip','Effects.zip','8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59')
)
foreach($edition in $editions){
    $f=Join-Path $packagesPath $edition[0]
    if((Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ine $edition[2]){throw "Check original download $($edition[0])"}
    $options+="-resource:$f,$($edition[1])"
}
foreach($name in 'mark.png','profile.png'){$options+="-resource:$assets\$name,$name"}
foreach($name in @('Payload','LocalPaths','Installer','Preferences','Choices','WindowsDesktop','Signature','Look','Wizard','Program')){
    $options+=Join-Path $source "$name.cs"
}
& "$env:ProgramFiles\dotnet\dotnet.exe" exec $roslyn.FullName @options
if($LASTEXITCODE -ne 0){throw 'Build failed'}
[pscustomobject]@{Name=[IO.Path]::GetFileName($file);SHA256=(Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant();Bytes=(Get-Item -LiteralPath $file).Length;Compiler=$roslyn.Directory.Parent.Parent.Name}
