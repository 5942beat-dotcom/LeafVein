# No SDK, installed app, execution-policy change or real Store registration is needed.
param([string]$Source=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$folder=Join-Path ([IO.Path]::GetTempPath()) ('LeafVein-identity-'+[Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory((Join-Path $folder 'app'))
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
  & "$folder\check.exe" $folder
  if($LASTEXITCODE -ne 0){throw 'Store identity fixture failed.'}
} finally {
  foreach($leaf in @('check.exe','app\ChatGPT.exe','AppxManifest.xml')){
    [IO.File]::Delete((Join-Path $folder $leaf))
  }
  [IO.Directory]::Delete((Join-Path $folder 'app'))
  [IO.Directory]::Delete($folder)
}
