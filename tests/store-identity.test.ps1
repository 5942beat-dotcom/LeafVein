# No SDK, installed app, execution-policy change or real Store registration is needed.
param([string]$Source=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$folder=Join-Path ([IO.Path]::GetTempPath()) ('LeafVein-identity-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory((Join-Path $folder 'app'))
$full='OpenAI.Codex_1.2.3.4_x64__2p2nqsd0c76g0'
$store="$folder\volume\WindowsApps"
$registered="$folder\registered\$full"
$outside="$folder\outside\$full"
$wrong="$folder\wrong\$full"
$leaf="$folder\nested"
$physical="$store\$full"
$resources="$physical\app\resources"
$otherPackage="$folder\other\WindowsApps\$full"
$via="$folder\via"
$linkedResources="$otherPackage\app\resources"
$linkedCli="$store\other\app\resources\codex.exe"
$links=@($via,$linkedResources,$linkedCli,$registered,$outside,$wrong,"$leaf\app")
try {
  $compiler=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
  & $compiler /nologo /platform:x64 /codepage:65001 /r:System.Xml.Linq.dll "/out:$folder\check.exe" "$Source\tools\WorkspaceStore.cs" "$PSScriptRoot\StoreIdentityFixture.cs"
  if($LASTEXITCODE -ne 0){throw 'Identity fixture did not compile.'}
  [IO.File]::WriteAllText("$folder\app\ChatGPT.exe",'inert fixture')
  [IO.File]::WriteAllText("$folder\AppxManifest.xml",'<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10">
    <Identity Name="OpenAI.Codex" Publisher="CN=Fixture" ProcessorArchitecture="x64" Version="1.2.3.4"/>
    <Applications><Application Id="App" Executable="app\ChatGPT.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="ChatGPT"/>
    </Application></Applications></Package>')
  # No changes under the real WindowsApps folder. Only the volume lookup
  # is a fixture. Resolve actual Windows directory handles and junctions.
  foreach($d in "$store\$full","$folder\other\WindowsApps\$full","$store\other"){
    [void][IO.Directory]::CreateDirectory("$d\app")
    [IO.File]::Copy("$folder\app\ChatGPT.exe","$d\app\ChatGPT.exe")
    [IO.File]::Copy("$folder\AppxManifest.xml","$d\AppxManifest.xml")
  }
  foreach($link in $links){[void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($link))}
  [void][IO.Directory]::CreateDirectory($resources)
  [void][IO.Directory]::CreateDirectory("$folder\app\resources")
  [IO.File]::WriteAllText("$resources\codex.exe",'inert CLI fixture')
  $null=New-Item -ItemType HardLink -Path "$folder\app\resources\codex.exe" -Target "$folder\app\ChatGPT.exe"
  [IO.File]::Copy("$folder\AppxManifest.xml","$leaf\AppxManifest.xml")
  $null=New-Item -ItemType Junction -Path $registered -Target "$store\$full"
  $null=New-Item -ItemType Junction -Path $outside -Target "$folder\other\WindowsApps\$full"
  $null=New-Item -ItemType Junction -Path $wrong -Target "$store\other"
  $null=New-Item -ItemType Junction -Path "$leaf\app" -Target "$folder\app"
  $null=New-Item -ItemType Junction -Path $via -Target "$folder\registered"
  $null=New-Item -ItemType Junction -Path $linkedResources -Target $resources
  $null=New-Item -ItemType Junction -Path $linkedCli -Target $resources
  & "$folder\check.exe" $folder $store $registered $outside $wrong $leaf "$via\$full" $otherPackage "$store\other"
  if($LASTEXITCODE -ne 0){throw 'Store identity fixture failed.'}
} finally {
  foreach($link in $links){
    if([IO.Directory]::Exists($link)){
      if((Get-Item -LiteralPath $link -Force).LinkType -ne 'Junction'){throw 'Unexpected fixture link'}
      [IO.Directory]::Delete($link)
    }
  }
  foreach($d in $resources,"$folder\app\resources","$store\other\app\resources"){
    [IO.File]::Delete("$d\codex.exe")
    if([IO.Directory]::Exists($d)){[IO.Directory]::Delete($d)}
  }
  foreach($d in "$store\$full","$folder\other\WindowsApps\$full","$store\other"){
    [IO.File]::Delete("$d\app\ChatGPT.exe")
    [IO.File]::Delete("$d\AppxManifest.xml")
    if([IO.Directory]::Exists("$d\app")){[IO.Directory]::Delete("$d\app")}
    if([IO.Directory]::Exists($d)){[IO.Directory]::Delete($d)}
  }
  [IO.File]::Delete("$leaf\AppxManifest.xml")
  foreach($d in $store,"$folder\volume","$folder\other\WindowsApps","$folder\other","$folder\registered","$folder\outside","$folder\wrong",$leaf){
    if([IO.Directory]::Exists($d)){[IO.Directory]::Delete($d)}
  }
  foreach($leaf in @('check.exe','app\ChatGPT.exe','AppxManifest.xml')){
    [IO.File]::Delete((Join-Path $folder $leaf))
  }
  [IO.Directory]::Delete((Join-Path $folder 'app'))
  [IO.Directory]::Delete($folder)
}
