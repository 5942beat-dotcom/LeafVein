[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Bin,[Parameter(Mandatory=$true)][string]$Report,[ValidateSet('ui','engine','host','small','startup','upgrade','preferences','all')][string]$Suite="all")
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$binPath=(Resolve-Path -LiteralPath $Bin).Path
$fx=Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
$compiler=Get-ChildItem -Path "$env:ProgramFiles\dotnet\sdk\*\Roslyn\bincore\csc.dll" -File |
    Sort-Object -Property @{Expression={[version]$_.Directory.Parent.Parent.Name.Split('-')[0]}} -Descending |Select-Object -First 1
$exe=Join-Path $binPath 'MorningDew-1.0.1-Setup-win-x64.exe'
$test=Join-Path $binPath 'Wizard.Tests.exe'
$opts=@('-nologo','-target:exe','-nostdlib+','-noconfig','-langversion:7.3','-utf8output','-codepage:65001',
        '-platform:x64','-warnaserror+',"-out:$test","-r:$exe","-win32manifest:$PSScriptRoot\..\..\agy\release\wizard\app.manifest")
foreach($r in @('mscorlib','System','System.Core','System.Xaml','System.Web.Extensions','System.Management','System.Xml','System.IO.Compression',
    'System.Security','WPF\WindowsBase','WPF\PresentationCore','WPF\PresentationFramework','WPF\UIAutomationTypes','WPF\UIAutomationProvider')){
    $opts+="-r:$fx\$r.dll"
}
foreach($testFile in 'Tests.cs','Engine.cs','Interface.cs','Host.cs','Links.cs','Preferences.cs') {
    $path=Join-Path $PSScriptRoot $testFile
    $opts+=$path
}
& "$env:ProgramFiles\dotnet\dotnet.exe" exec $compiler.FullName @opts
if($LASTEXITCODE -ne 0){throw 'Test build failed'}
if($Suite -eq 'engine' -or $Suite -eq 'all') {
    $sandbox=Join-Path ([IO.Path]::GetTempPath()) ('dew-link-test-'+[guid]::NewGuid().ToString('N'))
    $target=Join-Path $sandbox 'empty'
    $link=Join-Path $sandbox 'profile'
    if(Test-Path -LiteralPath $sandbox){throw 'Choose an unused fixture root.'}
    [void][IO.Directory]::CreateDirectory($target)
    try{
        [void](New-Item -ItemType Junction -Path $link -Target $target)
        & $test $Report $Suite $link
        if($LASTEXITCODE -ne 0){throw 'Test failure'}
    }finally{
        $item=Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
        if($item -and $item.LinkType -eq 'Junction' -and $item.Target -eq $target) {
            Remove-Item -LiteralPath $link
            [IO.Directory]::Delete($target,$false)
            [IO.Directory]::Delete($sandbox,$false)
        }
    }
}else{
    & $test $Report $Suite
    if($LASTEXITCODE -ne 0){throw 'Test failure'}
}
